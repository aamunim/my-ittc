<?php

namespace App\Http\Middleware;

use App\Support\Visits;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CountVisit
{
    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    /** Once the page has been sent, so nobody waits for it; and a fault here is nobody's trouble. */
    public function terminate(Request $request, Response $response): void
    {
        if ($request->isMethod('GET') && $response->getStatusCode() === 200) {
            rescue(fn () => Visits::count($request));
        }
    }
}
