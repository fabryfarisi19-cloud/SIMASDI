
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const BUCKET = "video-informasi";
const MAX_SIZE = 50 * 1024 * 1024;

async function cekAdmin() {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return {
      ok: false,
      status: 401,
      message: "Belum login",
    };
  }

  const role = (session.user as any).role ?? "";

  if (role !== "Admin") {
    return {
      ok: false,
      status: 403,
      message: "Akses hanya untuk Admin",
    };
  }

  return { ok: true, status: 200, message: "" };
}

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

// =====================================================
// POST: MEMBUAT SIGNED URL ATAU MENYIMPAN METADATA
// =====================================================

export async function POST(request: Request) {
  try {
    const auth = await cekAdmin();

    if (!auth.ok) {
      return jsonError(auth.message, auth.status);
    }

    const body = await request.json();

    // =================================================
    // TAHAP 1: BUAT SIGNED UPLOAD URL
    // =================================================

    if (body.action === "create-upload") {
      const judul = String(body.judul ?? "").trim();
      const namaFile = String(body.nama_file ?? "").trim();
      const ukuran = Number(body.ukuran);

      if (!judul || judul.length > 150) {
        return jsonError(
          "Judul video wajib diisi maksimal 150 karakter",
          400
        );
      }

      if (!namaFile || !Number.isFinite(ukuran)) {
        return jsonError(
          "Informasi file tidak valid",
          400
        );
      }

      if (
        !Number.isInteger(ukuran) ||
        ukuran <= 0 ||
        ukuran > MAX_SIZE
      ) {
        return jsonError(
          "Ukuran video maksimal 50 MB",
          400
        );
      }

      const safeName = namaFile
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(-150);

      const storagePath =
        `uploads/${crypto.randomUUID()}-${safeName}`;

      const { data, error } =
        await supabaseAdmin.storage
          .from(BUCKET)
          .createSignedUploadUrl(storagePath);

      if (error || !data) {
        console.error("SIGNED URL ERROR:", error);

        return jsonError(
          "Gagal membuat izin upload video",
          500
        );
      }

      return NextResponse.json({
        success: true,
        message: "Izin upload berhasil dibuat",
        data: {
          path: data.path,
          token: data.token,
        },
      });
    }

    // =================================================
    // TAHAP 2: SIMPAN METADATA VIDEO
    // =================================================

    if (body.action === "save-video") {
      const judul = String(body.judul ?? "").trim();
      const namaFile = String(body.nama_file ?? "").trim();
      const storagePath = String(
        body.storage_path ?? ""
      );

      if (!judul || judul.length > 150) {
        return jsonError("Judul video tidak valid", 400);
      }

      if (!namaFile || namaFile.length > 255) {
        return jsonError("Nama file tidak valid", 400);
      }

      // Hanya menerima file pada folder uploads
      const pathMatch = storagePath.match(
        /^uploads\/([a-f0-9-]{36})-([a-zA-Z0-9._-]+)$/i
      );

      if (!pathMatch) {
        return jsonError("Lokasi file tidak valid", 400);
      }

      // Pastikan file benar-benar sudah ada di Storage
      const { data: files, error: listError } =
        await supabaseAdmin.storage
          .from(BUCKET)
          .list("uploads", {
            search: storagePath.split("/").pop(),
            limit: 10,
          });

      if (listError) {
        console.error("CHECK STORAGE ERROR:", listError);

        return jsonError(
          "Gagal memeriksa file di Storage",
          500
        );
      }

      const uploadedFile = files?.find(
        (item) => item.name === storagePath.split("/").pop()
      );

      if (!uploadedFile) {
        return jsonError(
          "File video belum ditemukan di Storage",
          400
        );
      }

      const fileSize = Number(
        uploadedFile.metadata?.size
      );

      const contentType =
        uploadedFile.metadata?.mimetype ??
        uploadedFile.metadata?.contentType;

      if (
        !Number.isFinite(fileSize) ||
        fileSize <= 0 ||
        fileSize > MAX_SIZE
      ) {
        return jsonError(
          "Ukuran file video tidak valid atau melebihi 50 MB",
          400
        );
      }

      if (contentType !== "video/mp4") {
        await supabaseAdmin.storage
          .from(BUCKET)
          .remove([storagePath]);

        return jsonError(
          "File yang diunggah bukan MP4",
          400
        );
      }

      const {
        data: publicUrlData,
      } = supabaseAdmin.storage
        .from(BUCKET)
        .getPublicUrl(storagePath);

      const { data, error: dbError } =
        await supabaseAdmin
          .from("video_informasi")
          .insert({
            judul,
            nama_file: namaFile,
            storage_path: storagePath,
            url: publicUrlData.publicUrl,
            aktif: false,
          })
          .select()
          .single();

      if (dbError) {
        console.error(
          "DATABASE VIDEO ERROR:",
          dbError
        );

        await supabaseAdmin.storage
          .from(BUCKET)
          .remove([storagePath]);

        return jsonError(
          "Video berhasil diupload tetapi gagal disimpan ke database",
          500
        );
      }

      return NextResponse.json({
        success: true,
        message: "Video berhasil diupload",
        data,
      });
    }

    return jsonError("Aksi tidak dikenal", 400);
  } catch (error) {
    console.error("VIDEO INFORMASI POST ERROR:", error);

    return jsonError(
      "Terjadi kesalahan pada server",
      500
    );
  }
}

// =====================================================
// GET: DAFTAR VIDEO
// =====================================================

export async function GET() {
  try {
    const auth = await cekAdmin();

    if (!auth.ok) {
      return jsonError(auth.message, auth.status);
    }

    const { data, error } = await supabaseAdmin
      .from("video_informasi")
      .select(
        "id, judul, nama_file, storage_path, url, aktif, created_at, updated_at"
      )
      .order("created_at", { ascending: false });

    if (error) {
      console.error("GET VIDEO ERROR:", error);

      return jsonError(
        "Gagal mengambil daftar video",
        500
      );
    }

    return NextResponse.json({
      success: true,
      data: data ?? [],
    });
  } catch (error) {
    console.error("GET VIDEO ERROR:", error);

    return jsonError(
      "Terjadi kesalahan pada server",
      500
    );
  }
}

// =====================================================
// PATCH: AKTIFKAN VIDEO
// =====================================================

export async function PATCH(request: Request) {
  try {
    const auth = await cekAdmin();

    if (!auth.ok) {
      return jsonError(auth.message, auth.status);
    }

    const body = await request.json();
    const videoId = Number(body.id);

    if (!Number.isInteger(videoId) || videoId <= 0) {
      return jsonError("ID video tidak valid", 400);
    }

    const { data: target, error: findError } =
      await supabaseAdmin
        .from("video_informasi")
        .select("id")
        .eq("id", videoId)
        .maybeSingle();

    if (findError || !target) {
      return jsonError("Video tidak ditemukan", 404);
    }

    const { error: resetError } = await supabaseAdmin
      .from("video_informasi")
      .update({
        aktif: false,
        updated_at: new Date().toISOString(),
      })
      .eq("aktif", true);

    if (resetError) {
      console.error("RESET VIDEO ERROR:", resetError);

      return jsonError(
        "Gagal menonaktifkan video sebelumnya",
        500
      );
    }

    const { data, error } = await supabaseAdmin
      .from("video_informasi")
      .update({
        aktif: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", videoId)
      .select()
      .single();

    if (error) {
      console.error("ACTIVE VIDEO ERROR:", error);

      return jsonError(
        "Gagal mengaktifkan video",
        500
      );
    }

    return NextResponse.json({
      success: true,
      message: "Video berhasil diaktifkan",
      data,
    });
  } catch (error) {
    console.error("PATCH VIDEO ERROR:", error);

    return jsonError(
      "Terjadi kesalahan pada server",
      500
    );
  }
}

// =====================================================
// DELETE: HAPUS VIDEO
// =====================================================

export async function DELETE(request: Request) {
  try {
    const auth = await cekAdmin();

    if (!auth.ok) {
      return jsonError(auth.message, auth.status);
    }

    const body = await request.json();
    const videoId = Number(body.id);

    if (!Number.isInteger(videoId) || videoId <= 0) {
      return jsonError("ID video tidak valid", 400);
    }

    const { data: video, error: findError } =
      await supabaseAdmin
        .from("video_informasi")
        .select("id, storage_path, aktif")
        .eq("id", videoId)
        .single();

    if (findError || !video) {
      return jsonError("Video tidak ditemukan", 404);
    }

    if (video.aktif) {
      return jsonError(
        "Video yang sedang aktif tidak dapat dihapus. Aktifkan video lain terlebih dahulu.",
        400
      );
    }

    const { error: storageError } =
      await supabaseAdmin.storage
        .from(BUCKET)
        .remove([video.storage_path]);

    if (storageError) {
      console.error("DELETE STORAGE ERROR:", storageError);

      return jsonError(
        "Gagal menghapus file video",
        500
      );
    }

    const { error: dbError } = await supabaseAdmin
      .from("video_informasi")
      .delete()
      .eq("id", videoId);

    if (dbError) {
      console.error("DELETE DATABASE ERROR:", dbError);

      return jsonError(
        "File video sudah dihapus tetapi data database gagal dihapus",
        500
      );
    }

    return NextResponse.json({
      success: true,
      message: "Video berhasil dihapus",
    });
  } catch (error) {
    console.error("DELETE VIDEO ERROR:", error);

    return jsonError(
      "Terjadi kesalahan pada server",
      500
    );
  }
}
