
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    // 1. Periksa session login
    const session = await getServerSession(authOptions);

    if (!session?.user) {
      return NextResponse.json(
        {
          success: false,
          message: "Anda belum login.",
        },
        { status: 401 }
      );
    }

    // 2. Ambil ID pengguna dari session
  const penggunaId = (session.user as any).penggunaId;

    if (!penggunaId) {
      return NextResponse.json(
        {
          success: false,
          message: "Identitas pengguna tidak ditemukan.",
        },
        { status: 401 }
      );
    }

    // 3. Ambil parameter tanggal
    const searchParams = request.nextUrl.searchParams;

    const tanggalMulai = searchParams.get("tanggal_mulai");
    const tanggalSelesai = searchParams.get("tanggal_selesai");

    if (!tanggalMulai || !tanggalSelesai) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter tanggal belum lengkap.",
        },
        { status: 400 }
      );
    }

    const tanggalRegex = /^\d{4}-\d{2}-\d{2}$/;

    if (
      !tanggalRegex.test(tanggalMulai) ||
      !tanggalRegex.test(tanggalSelesai)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }
// Validasi tanggal kalender sebenarnya
function tanggalValid(tanggal: string) {
  const [tahun, bulan, hari] = tanggal.split("-").map(Number);

  const date = new Date(
    Date.UTC(tahun, bulan - 1, hari)
  );

  return (
    date.getUTCFullYear() === tahun &&
    date.getUTCMonth() === bulan - 1 &&
    date.getUTCDate() === hari
  );
}

if (
  !tanggalValid(tanggalMulai) ||
  !tanggalValid(tanggalSelesai)
) {
  return NextResponse.json(
    {
      success: false,
      message: "Tanggal yang dimasukkan tidak valid.",
    },
    { status: 400 }
  );
}
    if (tanggalMulai > tanggalSelesai) {
      return NextResponse.json(
        {
          success: false,
          message: "Rentang tanggal tidak valid.",
        },
        { status: 400 }
      );
    }

    // 4. Ambil hanya absensi milik akun yang login
    const {
      data: absensi,
      error,
    } = await supabaseAdmin
      .from("absensi_finger")
      .select(`
        id,
        tanggal,
        jam_masuk,
        jam_pulang,
        jarak_masuk,
        jarak_pulang,
        status,
        keterangan
      `)
      .eq("pengguna_id", penggunaId)
      .gte("tanggal", tanggalMulai)
      .lte("tanggal", tanggalSelesai)
      .order("tanggal", {
        ascending: false,
      });

    if (error) {
      console.error("RIWAYAT ABSENSI ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil riwayat absensi.",
        },
        { status: 500 }
      );
    }

    // 5. Hitung statistik
    const data = absensi || [];

    const statistik = {
      total: data.length,

      hadir: data.filter(
        (item) =>
          String(item.status).toLowerCase() === "hadir"
      ).length,

      terlambat: data.filter(
        (item) =>
          String(item.status).toLowerCase() === "terlambat"
      ).length,

      izin: data.filter(
        (item) =>
          String(item.status).toLowerCase() === "izin"
      ).length,

      sakit: data.filter(
        (item) =>
          String(item.status).toLowerCase() === "sakit"
      ).length,

      tidak_hadir: data.filter(
        (item) =>
          String(item.status).toLowerCase() === "tidak hadir"
      ).length,
    };

    // 6. Kirim hasil
    return NextResponse.json({
      success: true,
      statistik,
      total_data: data.length,
      data,
    });

  } catch (error) {
    console.error("RIWAYAT ABSENSI EXCEPTION:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
