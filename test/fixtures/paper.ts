export function paper(text: string, edition: string) {
  const stream = `BT /F1 11 Tf 40 600 Td 14 TL (${text.replaceAll("\n", ") Tj T* (")}) Tj ET\n`;
  let body = `%PDF-1.4\n%${edition}\n`;
  const offsets = [0];
  for (const object of [
    "/Type /Catalog /Pages 2 0 R",
    "/Type /Pages /Kids [3 0 R] /Count 1",
    "/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >>",
    `/Length ${stream.length} >>\nstream\n${stream}endstream`,
    "/Type /Font /Subtype /Type1 /BaseFont /Helvetica",
  ]) {
    offsets.push(body.length);
    body += `${offsets.length - 1} 0 obj\n<< ${object}${object.endsWith("endstream") ? "" : " >>"}\nendobj\n`;
  }
  const start = body.length;
  return `${body}xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
}
