// The code on the device screen holds only a random pairing code: "silidsense:pair:<CODE>".
const CODE = /^[A-HJ-NP-Z2-9]{12}$/;

export function parsePairingQr(data: string): string | null {
  const s = data.trim();
  const m = /^silidsense:pair:([A-Za-z0-9]{12})$/.exec(s);
  const code = (m ? m[1] : s).toUpperCase();
  return CODE.test(code) ? code : null;
}

export const pairingQrContent = (code: string) => `silidsense:pair:${code}`;
