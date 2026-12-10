import {
  formatFileSize,
  getConvertedFilesMap,
  getConvertedFileClasses,
  getConvertedFileEntries,
  reffileCompareFn,
  SUPPLEMENT_UPLOAD_FILE_CLASSES,
} from './BiblioFileManagement';

let nextId = 1;
const makeFile = (display_name, file_class, file_extension = 'md') => ({
  referencefile_id: nextId++,
  display_name,
  file_class,
  file_extension,
  referencefile_mods: [],
});

const MAIN_CLASSES = [
  'converted_merged_main',
  'converted_grobid_main',
  'converted_docling_main',
  'converted_marker_main',
];

const SUPPLEMENT_CLASSES = [
  'converted_merged_supplement',
  'converted_grobid_supplement',
  'converted_docling_supplement',
  'converted_marker_supplement',
];

describe('getConvertedFileClasses', () => {
  test('main rows show main converted classes in merged/grobid/docling/marker order', () => {
    expect(getConvertedFileClasses('main')).toEqual(MAIN_CLASSES);
  });

  test('nXML rows show main converted classes (nXML→markdown outputs are converted_merged_main)', () => {
    expect(getConvertedFileClasses('nXML')).toEqual(MAIN_CLASSES);
  });

  test('supplement rows show supplement converted classes', () => {
    expect(getConvertedFileClasses('supplement')).toEqual(SUPPLEMENT_CLASSES);
  });

  test('other file classes show no converted files', () => {
    expect(getConvertedFileClasses('figure')).toEqual([]);
    expect(getConvertedFileClasses('tei')).toEqual([]);
    expect(getConvertedFileClasses(undefined)).toEqual([]);
  });
});

describe('getConvertedFilesMap', () => {
  test('groups converted files under the source display_name by stripping method suffixes', () => {
    const merged = makeFile('PMC123_merged', 'converted_merged_main');
    const grobid = makeFile('PMC123_grobid', 'converted_grobid_main');
    const map = getConvertedFilesMap([
      makeFile('PMC123', 'main', 'pdf'),
      merged,
      grobid,
    ]);
    expect(map).toEqual({
      PMC123: {
        converted_merged_main: merged,
        converted_grobid_main: grobid,
      },
    });
  });

  test('groups _nxml markdown under the nXML source display_name', () => {
    const nxmlMd = makeFile('PMC456_nxml', 'converted_merged_main');
    const map = getConvertedFilesMap([
      makeFile('PMC456', 'nXML', 'xml'),
      nxmlMd,
    ]);
    expect(map).toEqual({
      PMC456: { converted_merged_main: nxmlMd },
    });
  });

  test('ignores non-converted file classes', () => {
    expect(getConvertedFilesMap([makeFile('PMC123', 'main', 'pdf')])).toEqual({});
  });
});

describe('getConvertedFileEntries', () => {
  test('returns ordered labeled entries for a main row', () => {
    const merged = makeFile('PMC123_merged', 'converted_merged_main');
    const grobid = makeFile('PMC123_grobid', 'converted_grobid_main');
    const mainRow = makeFile('PMC123', 'main', 'pdf');
    const map = getConvertedFilesMap([mainRow, merged, grobid]);
    expect(getConvertedFileEntries(mainRow, map)).toEqual([
      { file: merged, label: 'merged' },
      { file: grobid, label: 'grobid' },
    ]);
  });

  test('returns the nXML-derived markdown for an nXML row', () => {
    const nxmlMd = makeFile('PMC456_nxml', 'converted_merged_main');
    const nxmlRow = makeFile('PMC456', 'nXML', 'xml');
    const map = getConvertedFilesMap([nxmlRow, nxmlMd]);
    expect(getConvertedFileEntries(nxmlRow, map)).toEqual([
      { file: nxmlMd, label: 'merged' },
    ]);
  });

  test('includes legacy tei-derived markdown (_tei suffix) on the main row', () => {
    const teiMd = makeFile('PMC123_tei', 'converted_merged_main');
    const mainRow = makeFile('PMC123', 'main', 'pdf');
    const map = getConvertedFilesMap([mainRow, teiMd]);
    expect(getConvertedFileEntries(mainRow, map)).toEqual([
      { file: teiMd, label: 'merged' },
    ]);
  });

  test('shows _nxml markdown only on the nXML row when main and nXML share a display_name', () => {
    const nxmlMd = makeFile('PMC789_nxml', 'converted_merged_main');
    const mainRow = makeFile('PMC789', 'main', 'pdf');
    const nxmlRow = makeFile('PMC789', 'nXML', 'xml');
    const map = getConvertedFilesMap([mainRow, nxmlRow, nxmlMd]);
    expect(getConvertedFileEntries(nxmlRow, map)).toEqual([
      { file: nxmlMd, label: 'merged' },
    ]);
    expect(getConvertedFileEntries(mainRow, map)).toEqual([]);
  });

  test('does not show non-nXML-derived markdown on the nXML row', () => {
    const teiMd = makeFile('PMC321_tei', 'converted_merged_main');
    const nxmlRow = makeFile('PMC321', 'nXML', 'xml');
    const map = getConvertedFilesMap([nxmlRow, teiMd]);
    expect(getConvertedFileEntries(nxmlRow, map)).toEqual([]);
  });

  test('returns supplement entries for a supplement row', () => {
    const merged = makeFile('supp1_merged', 'converted_merged_supplement');
    const suppRow = makeFile('supp1', 'supplement', 'pdf');
    const map = getConvertedFilesMap([suppRow, merged]);
    expect(getConvertedFileEntries(suppRow, map)).toEqual([
      { file: merged, label: 'merged' },
    ]);
  });

  test('returns no entries for rows with no converted files', () => {
    const figureRow = makeFile('fig1', 'figure', 'jpg');
    expect(getConvertedFileEntries(figureRow, {})).toEqual([]);
  });
});

describe('Office supplements (SCRUM-6589)', () => {
  test('groups _xlsx / _docx markdown under the source display_name by extension', () => {
    const xlsxMd = makeFile('table_s1_xlsx', 'converted_merged_supplement');
    const docxMd = makeFile('table_s1_docx', 'converted_merged_supplement');
    const map = getConvertedFilesMap([
      makeFile('table_s1', 'supplement', 'xlsx'),
      makeFile('table_s1', 'supplement', 'docx'),
      xlsxMd,
      docxMd,
    ]);
    expect(map).toEqual({
      table_s1: { office: { xlsx: xlsxMd, docx: docxMd } },
    });
  });

  test('each of a same-named PDF, xlsx and docx row shows only its own conversion', () => {
    const pdfRow = makeFile('table_s1', 'supplement', 'pdf');
    const xlsxRow = makeFile('table_s1', 'supplement', 'xlsx');
    const docxRow = makeFile('table_s1', 'supplement', 'docx');
    const pdfMd = makeFile('table_s1_merged', 'converted_merged_supplement');
    const xlsxMd = makeFile('table_s1_xlsx', 'converted_merged_supplement');
    const docxMd = makeFile('table_s1_docx', 'converted_merged_supplement');
    const map = getConvertedFilesMap([pdfRow, xlsxRow, docxRow, pdfMd, xlsxMd, docxMd]);
    expect(getConvertedFileEntries(pdfRow, map)).toEqual([{ file: pdfMd, label: 'merged' }]);
    expect(getConvertedFileEntries(xlsxRow, map)).toEqual([{ file: xlsxMd, label: 'merged' }]);
    expect(getConvertedFileEntries(docxRow, map)).toEqual([{ file: docxMd, label: 'merged' }]);
  });

  test('an Office row without a conversion shows nothing, even if a same-named PDF converted', () => {
    const pdfMd = makeFile('table_s1_merged', 'converted_merged_supplement');
    const xlsxRow = makeFile('table_s1', 'supplement', 'XLSX');
    const map = getConvertedFilesMap([makeFile('table_s1', 'supplement', 'pdf'), xlsxRow, pdfMd]);
    expect(getConvertedFileEntries(xlsxRow, map)).toEqual([]);
  });
});

describe('Text supplements (SCRUM-7074)', () => {
  test('a csv, tsv and txt row each show their own conversion, apart from a same-named PDF', () => {
    const pdfRow = makeFile('table_s2', 'supplement', 'pdf');
    const csvRow = makeFile('table_s2', 'supplement', 'csv');
    const tsvRow = makeFile('table_s2', 'supplement', 'TSV');
    const txtRow = makeFile('table_s2', 'supplement', 'txt');
    const pdfMd = makeFile('table_s2_merged', 'converted_merged_supplement');
    const csvMd = makeFile('table_s2_csv', 'converted_merged_supplement');
    const tsvMd = makeFile('table_s2_tsv', 'converted_merged_supplement');
    const txtMd = makeFile('table_s2_txt', 'converted_merged_supplement');
    const map = getConvertedFilesMap([pdfRow, csvRow, tsvRow, txtRow, pdfMd, csvMd, tsvMd, txtMd]);
    expect(map.table_s2.office).toEqual({ csv: csvMd, tsv: tsvMd, txt: txtMd });
    expect(getConvertedFileEntries(csvRow, map)).toEqual([{ file: csvMd, label: 'merged' }]);
    expect(getConvertedFileEntries(tsvRow, map)).toEqual([{ file: tsvMd, label: 'merged' }]);
    expect(getConvertedFileEntries(txtRow, map)).toEqual([{ file: txtMd, label: 'merged' }]);
    expect(getConvertedFileEntries(pdfRow, map)).toEqual([{ file: pdfMd, label: 'merged' }]);
  });
});

describe('user_submitted files (SCRUM-6817)', () => {
  test('the supplement upload pulldown offers supplement and user_submitted', () => {
    expect(SUPPLEMENT_UPLOAD_FILE_CLASSES).toEqual(['supplement', 'user_submitted']);
  });

  test('user_submitted files sort after supplements and before other classes', () => {
    const files = [
      makeFile('fig1', 'figure', 'png'),
      makeFile('data_b', 'user_submitted', 'xlsx'),
      makeFile('supp1', 'supplement', 'pdf'),
      makeFile('data_a', 'user_submitted', 'csv'),
      makeFile('paper', 'main', 'pdf'),
    ];
    expect([...files].sort(reffileCompareFn).map((f) => f.display_name))
      .toEqual(['paper', 'supp1', 'data_a', 'data_b', 'fig1']);
  });
});

describe('formatFileSize (SCRUM-6867)', () => {
  it('is blank when the size is not known yet', () => {
    expect(formatFileSize(null)).toBe('');
    expect(formatFileSize(undefined)).toBe('');
  });

  it('shows bytes below 1 KB', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(1023)).toBe('1023 B');
  });

  it('uses one decimal below 10 and whole numbers above', () => {
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(12345)).toBe('12 KB');
    expect(formatFileSize(3.4 * 1024 * 1024)).toBe('3.4 MB');
    expect(formatFileSize(913 * 1024 * 1024)).toBe('913 MB');
    expect(formatFileSize(2 * 1024 ** 3)).toBe('2.0 GB');
  });

  it('moves to the next unit or drops the decimal when rounding reaches it', () => {
    expect(formatFileSize(Math.round(1023.6 * 1024))).toBe('1.0 MB');
    expect(formatFileSize(Math.round(1023.4 * 1024))).toBe('1023 KB');
    expect(formatFileSize(Math.round(9.96 * 1024))).toBe('10 KB');
    expect(formatFileSize(Math.round(9.94 * 1024))).toBe('9.9 KB');
  });
});
