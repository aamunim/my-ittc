<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * What public/js/lms.js sends without leaving the page gets no redirect to follow.
 * X-Beside "go": the address to go to, where what was done is then said. "save": that it is saved, or why not.
 */
class Beside
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $how = $request->header('X-Beside');
        if (! $how || ! $response->isRedirection()) {
            return $response;
        }
        if ($how !== 'save') {
            return response()->json(['to' => $response->headers->get('Location')]);
        }
        $why = $request->session()->pull('notice');
        $said = $request->session()->pull('ok');

        return response()->json(['message' => $why] + ($said ? ['said' => $said] : []), $why ? 422 : 200);
    }
}
