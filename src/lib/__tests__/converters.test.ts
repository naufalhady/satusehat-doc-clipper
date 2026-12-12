import { describe, expect, it } from 'vitest';
import { convertPageToMarkdown, htmlToMarkdown } from '@/lib/markdown';
import { convertPageToPlainText, htmlToPlainText } from '@/lib/plaintext';
import { buildDownloadFilename, slugify } from '@/lib/slug';
import type { ExtractedPage } from '@/types/extractor';

const SAMPLE_SECTION_HTML = `
<h3 id="pemetaan-nilai-medicationstatement">Pemetaan Nilai MedicationStatement</h3>
<p>Berikut pemetaan nilai untuk <code>MedicationStatement</code> yang direpresentasikan dalam peta referensi (<em>path</em>) ke properti terkait.</p>
<div class="admonition admonition-danger">
  <div class="admonition-heading">PENTING</div>
  <div class="admonition-content">
    <ol>
      <li>Setiap terdapat simbol asterik <code>*</code> bersifat <strong>WAJIB</strong>, contoh: <code>*Location.identifier</code>.</li>
      <li>Standar format Waktu adalah <strong>UTC +00</strong>.</li>
    </ol>
  </div>
</div>
<div class="admonition admonition-tip">
  <div class="admonition-heading">TIPS</div>
  <div class="admonition-content">
    <p>Silakan klik setiap teks variabel FHIR berwarna merah untuk membaca panduan lebih detail.</p>
  </div>
</div>
<ul>
  <li><a href="https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/medication-statement/#status"><code>*MedicationStatement.status</code></a></li>
  <li><a href="https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/medication-statement/#identifier"><code>MedicationStatement.identifier</code></a></li>
</ul>
<table>
  <thead>
    <tr>
      <th>Elemen FHIR</th>
      <th>Kardinalitas</th>
      <th>Keterangan</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>*status</code></td>
      <td>1..1</td>
      <td>Status pengobatan | aktif</td>
    </tr>
  </tbody>
</table>
<pre><code class="language-json">{
  "resourceType": "MedicationStatement",
  "status": "active"
}</code></pre>
`;

const SAMPLE_PAGE: ExtractedPage = {
  siteMode: 'satusehat',
  title: 'Rawat Inap',
  source:
    'https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/#pendaftaran-kunjungan-pasien',
  lastUpdated: '1 Desember 2026',
  tags: ['satusehat', 'interoperability', 'rawat-inap-new'],
  fullHtml: `<p>Panduan interoperabilitas modul Rawat Inap.</p>${SAMPLE_SECTION_HTML}`,
  sections: [
    {
      id: 'sec-1-pemetaan-nilai-medicationstatement',
      anchorId: 'pemetaan-nilai-medicationstatement',
      title: 'Pemetaan Nilai MedicationStatement',
      level: 3,
      html: SAMPLE_SECTION_HTML,
      parentId: null,
      childIds: [],
    },
  ],
  capturedAt: '2026-12-12 09:05',
};

describe('slug & filename helpers', () => {
  it('slugifies Indonesian titles cleanly', () => {
    expect(slugify('Pemetaan Nilai MedicationStatement')).toBe(
      'pemetaan-nilai-medicationstatement',
    );
    expect(slugify('3. Pengiriman Data Anamnesis')).toBe(
      '3-pengiriman-data-anamnesis',
    );
  });

  it('builds filenames for full page, single section, and multi-section', () => {
    expect(buildDownloadFilename(SAMPLE_PAGE, 'full', [], 'md')).toBe(
      'rawat-inap.md',
    );
    expect(
      buildDownloadFilename(SAMPLE_PAGE, 'sections', SAMPLE_PAGE.sections, 'md'),
    ).toBe('rawat-inap-pemetaan-nilai-medicationstatement.md');
    expect(
      buildDownloadFilename(
        SAMPLE_PAGE,
        'sections',
        [SAMPLE_PAGE.sections[0], { ...SAMPLE_PAGE.sections[0], id: 'sec-2' }],
        'txt',
      ),
    ).toBe('rawat-inap-2-sections.txt');
  });
});

describe('Markdown converter (Obsidian & AI Agent)', () => {
  it('generates YAML frontmatter with Obsidian properties and auto tags', () => {
    const md = convertPageToMarkdown(
      SAMPLE_PAGE,
      'sections',
      new Set(['sec-1-pemetaan-nilai-medicationstatement']),
    );

    expect(md).toContain('---');
    expect(md).toContain('title: "Rawat Inap — Pemetaan Nilai MedicationStatement"');
    expect(md).toContain(
      'source: "https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/#pendaftaran-kunjungan-pasien"',
    );
    expect(md).toContain('last_updated: "1 Desember 2026"');
    expect(md).toContain('  - satusehat');
    expect(md).toContain('  - interoperability');
  });

  it('converts SATUSEHAT PENTING & TIPS boxes to Obsidian callouts', () => {
    const md = htmlToMarkdown(SAMPLE_SECTION_HTML);

    expect(md).toContain('> [!important] PENTING');
    expect(md).toContain('> 1. Setiap terdapat simbol asterik `*` bersifat **WAJIB**');
    expect(md).toContain('> [!tip] TIPS');
    expect(md).toContain('> Silakan klik setiap teks variabel FHIR berwarna merah');
  });

  it('preserves FHIR tables, JSON code blocks, mandatory asterisks, and absolute links', () => {
    const md = htmlToMarkdown(SAMPLE_SECTION_HTML);

    expect(md).toContain(
      '- [`*MedicationStatement.status`](https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/medication-statement/#status)',
    );
    expect(md).toContain('| Elemen FHIR | Kardinalitas | Keterangan |');
    expect(md).toContain('| :--- | :--- | :--- |');
    expect(md).toContain('| `*status` | 1..1 | Status pengobatan \\| aktif |');
    expect(md).toContain('```json\n{\n  "resourceType": "MedicationStatement"');
  });

  it('unwraps AsciiDoc/Antora table-based admonition callouts without turning them into centered tables', () => {
    const asciidocHtml = `
      <div class="admonitionblock important">
        <table>
          <tbody>
            <tr>
              <td class="icon"><i class="fa icon-important" title="PENTING"></i></td>
              <td class="content">
                <ol>
                  <li>Simbol asterik <code>*</code> bersifat <strong>WAJIB</strong>.</li>
                  <li>Standar waktu adalah <strong>UTC +00</strong>.</li>
                </ol>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="admonitionblock tip">
        <table>
          <tbody>
            <tr>
              <td class="icon"></td>
              <td class="content"><p>Silakan klik variabel FHIR berwarna merah.</p></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    const md = htmlToMarkdown(asciidocHtml);
    expect(md).toContain('> [!important] PENTING');
    expect(md).toContain('> 1. Simbol asterik `*` bersifat **WAJIB**.');
    expect(md).toContain('> 2. Standar waktu adalah **UTC +00**.');
    expect(md).toContain('> [!tip] TIPS');
    expect(md).toContain('> Silakan klik variabel FHIR berwarna merah.');
    expect(md).not.toContain('| --- |');
    expect(md).not.toContain('| :--- |');

    const txt = htmlToPlainText(asciidocHtml);
    expect(txt).toContain('[PENTING]');
    expect(txt).toContain('  1. Simbol asterik * bersifat WAJIB.');
    expect(txt).toContain('[TIPS]');
    expect(txt).toContain('  Silakan klik variabel FHIR berwarna merah.');
    expect(txt).not.toContain('|  |');
  });

  it('formats heading anchor links cleanly around the heading title', () => {
    const headingHtml = `
      <h3 id="_pemetaan_nilai_familymemberhistory">
        <a class="anchor" href="https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/#_pemetaan_nilai_familymemberhistory"></a>Pemetaan Nilai FamilyMemberHistory
      </h3>
    `;

    const md = htmlToMarkdown(headingHtml);
    expect(md).toBe(
      '### [Pemetaan Nilai FamilyMemberHistory](https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/#_pemetaan_nilai_familymemberhistory)',
    );

    const txt = htmlToPlainText(headingHtml);
    expect(txt).toBe(
      '--- Pemetaan Nilai FamilyMemberHistory (https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/#_pemetaan_nilai_familymemberhistory) ---',
    );
  });

  it('handles Antora multi-paragraph list items, nested div.ulist, details summary, and table captions', () => {
    const antoraHtml = `
      <details>
        <summary class="title">Details</summary>
        <div class="content">
          <table>
            <caption class="title">Tabel 1. Riwayat Perubahan</caption>
            <thead><tr><th>Versi</th><th>Deskripsi</th></tr></thead>
            <tbody>
              <tr>
                <td>v1.0</td>
                <td><div class="ulist"><ul><li><p>Item satu.</p></li><li><p>Item dua.</p></li></ul></div></td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
      <ol>
        <li>
          <p>Baris utama.</p>
          <p><strong>Contoh:</strong> Detail tambahan.</p>
          <div class="ulist"><ul><li><p>Sub-item A</p></li></ul></div>
        </li>
      </ol>
    `;

    const md = htmlToMarkdown(antoraHtml);
    expect(md).not.toContain('\nDetails\n');
    expect(md).toContain('**Tabel 1. Riwayat Perubahan**');
    expect(md).toContain('| v1.0 | - Item satu.<br>- Item dua. |');
    expect(md).toContain('1. Baris utama.\n  **Contoh:** Detail tambahan.\n  - Sub-item A');

    const txt = htmlToPlainText(antoraHtml);
    expect(txt).toContain('Tabel 1. Riwayat Perubahan');
    expect(txt).toContain('| v1.0 | - Item satu.; - Item dua. |');
    expect(txt).toContain('1. Baris utama.\n  Contoh: Detail tambahan.\n  - Sub-item A');
  });

  it('escapes FHIR <?> choice-type tokens in prose/headings so Obsidian does not swallow following lines', () => {
    const choiceHtml = `
      <h2 id="familymemberhistory-born">
        <a class="anchor" href="https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/family-member-history/#familymemberhistory-born"></a>FamilyMemberHistory.born&lt;?&gt;
      </h2>
      <p>Untuk <code>FamilyMemberHistory.born&lt;?&gt;</code> pilih salah satu tipe.</p>
    `;

    const md = htmlToMarkdown(choiceHtml);
    expect(md).toContain(
      '## [FamilyMemberHistory.born\\<?>](https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/family-member-history/#familymemberhistory-born)',
    );
    // Inside inline code, <?> must remain unescaped
    expect(md).toContain('`FamilyMemberHistory.born<?>`');
  });
});

describe('Plain Text converter (.txt)', () => {
  it('converts SATUSEHAT section into clean structured plain text', () => {
    const txt = convertPageToPlainText(
      SAMPLE_PAGE,
      'sections',
      new Set(['sec-1-pemetaan-nilai-medicationstatement']),
    );

    expect(txt).toContain('TITLE: Rawat Inap — Pemetaan Nilai MedicationStatement');
    expect(txt).toContain('LAST UPDATED: 1 Desember 2026');
    expect(txt).toContain('--- Pemetaan Nilai MedicationStatement ---');
    expect(txt).toContain('[PENTING]');
    expect(txt).toContain('[TIPS]');
    expect(txt).toContain(
      '- *MedicationStatement.status (https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/medication-statement/#status)',
    );
    expect(txt).toContain('| *status | 1..1 | Status pengobatan | aktif |');
  });
});
