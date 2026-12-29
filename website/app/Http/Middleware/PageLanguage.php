<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

/** English at /, Bangla at /bn, and links that stay in the page's language. Staff only is in English unless a staff member has chosen Bangla. */
class PageLanguage
{
    // Holds the language of Staff only. Not a secret, and read before cookies are decrypted.
    public const STAFF = 'staff_language';

    // Addresses that are the same for both.
    private const SHARED = '~^/(?:bn|staff|storage|css|js|img|fonts|vendor|count|sitemap\.xml|robots\.txt)(?:/|$)~';

    public function handle(Request $request, Closure $next): Response
    {
        $bangla = $request->is('bn', 'bn/*');
        self::set($bangla);
        if ($request->is('staff', 'staff/*')) {
            app()->setLocale($request->cookie(self::STAFF) === 'bn' ? 'bn' : 'en');
        }

        return $next($request);
    }

    public static function set(bool $bangla): void
    {
        app()->setLocale($bangla ? 'bn' : 'en');
        URL::formatPathUsing(fn (string $path) => $bangla ? self::bangla($path) : $path);
    }

    public static function bangla(string $path): string
    {
        return preg_match(self::SHARED, $path) ? $path : '/bn'.$path;
    }
}
