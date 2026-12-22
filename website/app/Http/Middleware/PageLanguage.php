<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

/** English at /, Bangla at /bn, and links that stay in the page's language. Staff only is in Bangla. */
class PageLanguage
{
    // Addresses that are the same for both.
    private const SHARED = '~^/(?:bn|staff|storage|css|js|img|fonts|vendor|sitemap\.xml|robots\.txt)(?:/|$)~';

    public function handle(Request $request, Closure $next): Response
    {
        $bangla = $request->is('bn', 'bn/*');
        self::set($bangla);
        if ($request->is('staff', 'staff/*')) {
            app()->setLocale('bn');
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
