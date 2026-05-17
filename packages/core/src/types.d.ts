/**
 * Ambient declarations for runtime deps that do not ship TypeScript types
 * (or are optional peers we don't install at build time).
 */

declare module 'pdf-parse' {
  interface PdfData {
    text: string;
    info?: { Title?: string };
  }
  const pdfParse: (data: Uint8Array | Buffer) => Promise<PdfData>;
  export default pdfParse;
}

declare module 'tesseract.js' {
  export function recognize(
    image: Uint8Array | Buffer | string,
    langs?: string,
    options?: unknown,
  ): Promise<{ data: { text: string } }>;
}
