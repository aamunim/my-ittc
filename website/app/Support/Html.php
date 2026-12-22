<?php

namespace App\Support;

use Symfony\Component\HtmlSanitizer\HtmlSanitizer;
use Symfony\Component\HtmlSanitizer\HtmlSanitizerConfig;

/**
 * The text staff write. It is stored clean, with this site's own address as "site:", so it still
 * works when the site moves to another address.
 */
class Html
{
    public static function clean(?string $html): ?string
    {
        if (blank(strip_tags((string) $html, '<img>'))) {
            return null;
        }
        $config = (new HtmlSanitizerConfig)
            ->allowElement('a', ['href'])
            ->allowElement('figure', ['class', 'data-trix-attachment', 'data-trix-content-type', 'data-trix-attributes'])
            ->allowElement('figcaption', ['class'])
            ->allowElement('img', ['src', 'alt', 'width', 'height'])
            ->allowLinkSchemes(['https', 'http', 'mailto', 'tel'])
            ->allowRelativeLinks()
            ->allowMediaSchemes(['https'])
            ->allowRelativeMedias()
            ->withMaxInputLength(2_000_000);
        foreach (['p', 'br', 'h2', 'h3', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'blockquote', 'pre', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td'] as $tag) {
            $config = $config->allowElement($tag);
        }
        if (app()->environment('local', 'testing')) {
            $config = $config->allowMediaSchemes(['https', 'http']);
        }

        $html = (new HtmlSanitizer($config))->sanitize($html);
        // The editor writes an empty line as two <br>: real paragraphs instead.
        $html = preg_replace_callback('~<p>(.*?)</p>~s', function ($m) {
            $parts = preg_split('~(?:<br\s*/?>\s*){2,}~', preg_replace('~(?:<br\s*/?>\s*)+$~', '', $m[1]));

            return implode('', array_map(fn ($p) => trim($p) === '' ? '' : "<p>$p</p>", $parts));
        }, $html) ?? $html;

        return str_replace(self::base(), 'site:/', $html);
    }

    public static function show(?string $html): string
    {
        // A link to one of this site's own pages stays in the visitor's language.
        $html = preg_replace_callback('~href="site:(/[^"]*)"~', fn ($m) => 'href="'.e(url(html_entity_decode($m[1]))).'"', (string) $html);

        return str_replace('site:/', self::base(), $html);
    }

    /** Plain text for lists and search results. */
    public static function excerpt(?string $html, int $length = 150): string
    {
        $text = html_entity_decode(strip_tags(str_replace('<', ' <', (string) $html)), ENT_QUOTES | ENT_HTML5);

        return str($text)->squish()->limit($length)->toString();
    }

    private static function base(): string
    {
        return rtrim((string) config('app.url'), '/').'/';
    }
}
