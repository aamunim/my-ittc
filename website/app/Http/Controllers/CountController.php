<?php

namespace App\Http\Controllers;

use App\Support\Usage;
use App\Support\Visits;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Crypt;

/** A page says that it was opened, or that it was in front of somebody for some more seconds. */
class CountController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $data = $request->validate(['v' => ['required', 'regex:/^[a-f0-9]{32}$/'], 'p' => 'required|string|starts_with:/|max:1000', 's' => 'required|integer|min:0|max:3600', 'o' => 'required|boolean', 'r' => 'nullable|string|max:200', 'w' => 'nullable|string|max:1000']);
        if (! Visits::isRobot($request)) {
            $person = isset($data['w']) ? rescue(fn () => Crypt::decryptString($data['w']), report: false) : null;
            $path = Usage::path($data['p']);
            Usage::sign(preg_match('~^/(learn|teachers)(/|$)~', $path) ? 'lms' : 'web', $data['v'], $path, (int) $data['s'], (bool) $data['o'], Usage::device((string) $request->userAgent()),
                preg_match('/^[st]\d{1,18}$/', (string) $person) ? $person : null, Usage::source($data['r'] ?? null));
        }

        return response()->noContent();
    }
}
