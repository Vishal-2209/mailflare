import { NextResponse } from "next/server";

export async function POST() {
	return NextResponse.json({ error: "Signups are disabled on this private instance" }, { status: 403 });
}
