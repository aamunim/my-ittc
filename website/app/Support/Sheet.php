<?php

namespace App\Support;

use DOMDocument;
use DOMElement;
use RuntimeException;
use ZipArchive;

/** The rows of an Excel or CSV file, or of cells copied from one: lists of texts. */
class Sheet
{
    public const MOST = 500;

    private const COLUMNS = 12;

    private const TOO_BIG = 15_000_000;

    /**
     * With $lines the new lines inside a cell stay.
     *
     * @return list<list<string>>
     */
    public static function file(string $path, bool $lines = false): array
    {
        $start = (string) file_get_contents($path, length: 4);
        if ($start === "PK\x03\x04") {
            return self::tidy(self::excel($path), $lines);
        }
        if ($start === "\xD0\xCF\x11\xE0") {
            throw new RuntimeException(__('This is an old kind of Excel file (.xls). Open it in Excel and use Save As to make it .xlsx.'));
        }

        return self::text((string) file_get_contents($path), $lines);
    }

    /** @return list<list<string>> */
    public static function text(string $text, bool $lines = false): array
    {
        if (str_starts_with($text, "\xFF\xFE")) {
            $text = mb_convert_encoding(substr($text, 2), 'UTF-8', 'UTF-16LE');
        }
        $text = preg_replace('/^\xEF\xBB\xBF/', '', $text);
        if (! mb_check_encoding($text, 'UTF-8') || str_contains($text, "\0")) {
            throw new RuntimeException(__('The file could not be read. Use an Excel (.xlsx) file, or copy from Excel and paste.'));
        }
        $first = strtok($text, "\r\n") ?: '';
        $between = collect(["\t", ';', ','])->sortByDesc(fn ($c) => substr_count($first, $c))->first();
        $stream = fopen('php://temp', 'r+');
        fwrite($stream, $text);
        rewind($stream);
        $rows = [];
        while (count($rows) <= self::MOST + 1 && ($row = fgetcsv($stream, null, $between, '"', '')) !== false) {
            if (trim(implode('', $row)) !== '') {
                $rows[] = $row;
            }
        }

        return self::tidy($rows, $lines);
    }

    /** An .xlsx file of these rows, or a CSV when the server cannot zip. The first row is the headings. Returns [its path, its extension]. */
    public static function make(array $rows): array
    {
        $path = tempnam(sys_get_temp_dir(), 'sheet');
        if (! class_exists(ZipArchive::class)) {
            $out = fopen($path, 'w');
            fwrite($out, "\xEF\xBB\xBF");
            foreach ($rows as $row) {
                // A name that begins like a formula stays a name.
                fputcsv($out, array_map(fn ($c) => is_string($c) && preg_match('/^[=+\-@\t\r]/', $c) ? "'$c" : $c, $row), ',', '"', '');
            }
            fclose($out);

            return [$path, 'csv'];
        }
        $xml = '';
        foreach (array_values($rows) as $i => $row) {
            $xml .= '<row>';
            foreach ($row as $cell) {
                $xml .= is_int($cell) || is_float($cell) ? "<c><v>$cell</v></c>" : '<c t="inlineStr"'.($i ? '' : ' s="1"').'><is><t xml:space="preserve">'.htmlspecialchars((string) $cell, ENT_XML1 | ENT_SUBSTITUTE).'</t></is></c>';
            }
            $xml .= '</row>';
        }
        $head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        $main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
        $rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
        $of = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        $type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE);
        $zip->addFromString('[Content_Types].xml', "$head<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"$type.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"$type.worksheet+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"$type.styles+xml\"/></Types>");
        $zip->addFromString('_rels/.rels', "$head<Relationships xmlns=\"$rels\"><Relationship Id=\"rId1\" Type=\"$of/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
        $zip->addFromString('xl/_rels/workbook.xml.rels', "$head<Relationships xmlns=\"$rels\"><Relationship Id=\"rId1\" Type=\"$of/worksheet\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Type=\"$of/styles\" Target=\"styles.xml\"/></Relationships>");
        $zip->addFromString('xl/workbook.xml', "$head<workbook xmlns=\"$main\" xmlns:r=\"$of\"><sheets><sheet name=\"Sheet1\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
        $zip->addFromString('xl/styles.xml', "$head<styleSheet xmlns=\"$main\"><fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts><fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills><borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"2\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/><xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/></cellXfs></styleSheet>");
        $zip->addFromString('xl/worksheets/sheet1.xml', "$head<worksheet xmlns=\"$main\"><cols><col min=\"1\" max=\"1\" width=\"14\" customWidth=\"1\"/><col min=\"2\" max=\"2\" width=\"30\" customWidth=\"1\"/><col min=\"3\" max=\"12\" width=\"18\" customWidth=\"1\"/></cols><sheetData>$xml</sheetData></worksheet>");
        $zip->close();

        return [$path, 'xlsx'];
    }

    private static function excel(string $path): array
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException(__('The server cannot read Excel files (PHP\'s zip is off). Copy the cells from Excel and paste them in the box below.'));
        }
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            throw new RuntimeException(__('The Excel file could not be opened.'));
        }
        try {
            $shared = [];
            if ($strings = self::part($zip, 'xl/sharedStrings.xml')) {
                foreach ($strings->getElementsByTagNameNS('*', 'si') as $one) {
                    $shared[] = self::words($one);
                }
            }
            $rows = [];
            foreach (self::part($zip, self::firstSheet($zip))?->getElementsByTagNameNS('*', 'row') ?? [] as $row) {
                $cells = [];
                foreach ($row->getElementsByTagNameNS('*', 'c') as $cell) {
                    $at = self::column($cell->getAttribute('r')) ?? count($cells);
                    if ($at >= self::COLUMNS) {
                        break;
                    }
                    $value = $cell->getElementsByTagNameNS('*', 'v')->item(0)?->textContent ?? '';
                    $cells[$at] = match ($cell->getAttribute('t')) {
                        's' => $shared[(int) $value] ?? '',
                        'inlineStr' => self::words($cell),
                        'e' => '',
                        default => $value,
                    };
                }
                if (implode('', $cells) === '') {
                    continue;
                }
                $rows[] = array_replace(array_fill(0, max(array_keys($cells)) + 1, ''), $cells);
                if (count($rows) > self::MOST + 1) {
                    break;
                }
            }

            return $rows;
        } finally {
            $zip->close();
        }
    }

    /** The first sheet as the workbook puts them, not as the files are named. */
    private static function firstSheet(ZipArchive $zip): string
    {
        $sheet = self::part($zip, 'xl/workbook.xml')?->getElementsByTagNameNS('*', 'sheet')->item(0);
        $id = $sheet?->getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        foreach (self::part($zip, 'xl/_rels/workbook.xml.rels')?->getElementsByTagNameNS('*', 'Relationship') ?? [] as $link) {
            if ($id && $link->getAttribute('Id') === $id) {
                $target = $link->getAttribute('Target');

                return str_starts_with($target, '/') ? ltrim($target, '/') : "xl/$target";
            }
        }

        return 'xl/worksheets/sheet1.xml';
    }

    private static function part(ZipArchive $zip, string $name): ?DOMDocument
    {
        $about = $zip->statName($name);
        if (! $about) {
            return null;
        }
        if ($about['size'] > self::TOO_BIG) {
            throw new RuntimeException(__('The Excel file is too large. Put only the rows you need in a separate file.'));
        }
        $xml = new DOMDocument;
        if (! @$xml->loadXML((string) $zip->getFromName($name), LIBXML_NONET | LIBXML_COMPACT)) {
            throw new RuntimeException(__('The Excel file could not be read.'));
        }

        return $xml;
    }

    /** A cell's text may be in parts, each with its own look. */
    private static function words(DOMElement $of): string
    {
        $words = '';
        foreach ($of->getElementsByTagNameNS('*', 't') as $part) {
            // Not how it is read aloud, which Japanese sheets add.
            $words .= $part->parentNode->localName === 'rPh' ? '' : $part->textContent;
        }

        return $words;
    }

    /** "C5" is the column 2. */
    private static function column(string $name): ?int
    {
        if (! preg_match('/^([A-Z]{1,3})\d+$/', $name, $m)) {
            return null;
        }

        return array_reduce(str_split($m[1]), fn ($n, $letter) => $n * 26 + ord($letter) - 64, 0) - 1;
    }

    /** Every row as long as the others, without the empty ones. */
    private static function tidy(array $rows, bool $lines): array
    {
        $space = $lines ? '/[^\S\n]+|[\x{00A0}\x{200B}\x{FEFF}]+/u' : '/[\s\x{00A0}\x{200B}\x{FEFF}]+/u';
        $rows = array_map(fn ($row) => array_map(fn ($cell) => mb_substr(trim(preg_replace($space, ' ', (string) $cell)), 0, 2000), array_slice($row, 0, self::COLUMNS)), $rows);
        $rows = array_values(array_filter($rows, fn ($row) => implode('', $row) !== ''));
        if (! $rows) {
            throw new RuntimeException(__('No text was found.'));
        }
        if (count($rows) > self::MOST + 1) {
            throw new RuntimeException(__('Up to :x rows at a time. Give the rest next time.', ['x' => Local::digits(self::MOST)]));
        }
        $wide = max(array_map(fn ($row) => max([0, ...array_keys(array_filter($row, fn ($cell) => $cell !== ''))]) + 1, $rows));

        return array_map(fn ($row) => array_slice(array_pad($row, $wide, ''), 0, $wide), $rows);
    }
}
