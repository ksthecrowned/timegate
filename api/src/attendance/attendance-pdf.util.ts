// pdfkit is CommonJS; default import breaks under Nest/ts compile.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');

export type AttendancePdfRow = {
  date: string;
  employeeName: string;
  branch: string;
  status: string;
  arrival: string;
  departure: string;
  worked: string;
  late: string;
  shift: string;
  leaveType: string;
};

export type AttendancePdfMeta = {
  from: string;
  to: string;
  companyName?: string | null;
  generatedAtIso?: string;
  generatedByEmail?: string | null;
  legalDigestSha256?: string;
  rowCount?: number;
  timeZone?: string;
};

const frDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

const MAX_ROWS = 10_000;

export function buildAttendanceDaysPdf(rows: AttendancePdfRow[], meta: AttendancePdfMeta): Promise<Buffer> {
  if (rows.length > MAX_ROWS) {
    return Promise.reject(new Error(`Période trop longue : ${MAX_ROWS} lignes au plus`));
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const generatedAtIso = meta.generatedAtIso ?? new Date().toISOString();
    const generatedAtLabel = new Date(generatedAtIso)
      .toLocaleString('fr-FR', { timeZone: meta.timeZone ?? 'UTC', dateStyle: 'short', timeStyle: 'short' });

    doc.fontSize(16).text('Registre de présence', { align: 'center' });
    doc.moveDown(0.5);
    if (meta.companyName) {
      doc.fontSize(11).text(meta.companyName, { align: 'center' });
    }
    doc.fontSize(10).text(`Du ${frDate(meta.from)} au ${frDate(meta.to)}`, { align: 'center' });
    doc.text(`Édité le ${generatedAtLabel}`, { align: 'center' });
    doc.text(`Généré par : ${meta.generatedByEmail ?? 'TimeGate'}`, { align: 'center' });
    doc.text(`Lignes : ${meta.rowCount ?? rows.length}`, { align: 'center' });
    if (meta.legalDigestSha256) {
      doc.fontSize(8).text(`Empreinte SHA-256 : ${meta.legalDigestSha256}`, {
        align: 'center',
      });
      doc.fontSize(10);
    }
    doc.moveDown();

    const headers = ['Date', 'Employé', 'Branche', 'Statut', 'Arrivée', 'Départ', 'Heures', 'Retard'];
    const colWidths = [58, 122, 110, 62, 42, 42, 42, 37];
    let y = doc.y;

    doc.fontSize(8).font('Helvetica-Bold');
    let x = doc.page.margins.left;
    headers.forEach((header, i) => {
      doc.text(header, x, y, { width: colWidths[i], lineBreak: false });
      x += colWidths[i];
    });
    y += 14;
    doc.font('Helvetica');

    for (const row of rows) {
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = doc.page.margins.top;
      }
      x = doc.page.margins.left;
      const values = [
        row.date,
        row.employeeName,
        row.branch,
        row.status,
        row.arrival,
        row.departure,
        row.worked,
        row.late,
      ];
      values.forEach((value, i) => {
        doc.text(value, x, y, { width: colWidths[i] - 4, height: 10, ellipsis: true, lineBreak: false });
        x += colWidths[i];
      });
      y += 12;
    }

    doc.end();
  });
}
