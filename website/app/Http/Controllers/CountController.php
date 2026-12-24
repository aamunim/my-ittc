<?php

namespace App\Http\Controllers;

use App\Models\AppCrash;
use App\Support\Usage;
use App\Support\Visits;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/** A page says that it was opened, or that it was in front of somebody for some more seconds. */
class CountController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $data = $request->validate(['v' => ['required', 'regex:/^[a-f0-9]{32}$/'], 'p' => 'required|string|starts_with:/|max:1000', 's' => 'required|integer|min:0|max:3600', 'o' => 'required|boolean', 'r' => 'nullable|string|max:200', 'w' => 'nullable|string|max:1000']);
        if (! Visits::isRobot($request)) {
            $path = Usage::path($data['p']);
            Usage::sign(preg_match('~^/(learn|teachers)(/|$)~', $path) ? 'lms' : 'web', $data['v'], $path, (int) $data['s'], (bool) $data['o'], Usage::device((string) $request->userAgent()),
                self::person($data['w'] ?? null), Usage::source($data['r'] ?? null));
        }

        return response()->noContent();
    }

    /**
     * The app tells what was in front, and when, in one go: at once, or once it is on a network again.
     * Its clock may be wrong, so "now" says what it shows.
     */
    public function app(Request $request): Response
    {
        $data = $request->validate([
            'v' => ['required', 'regex:/^[a-f0-9]{32}$/'], 'b' => ['required', 'regex:/^[a-f0-9]{32}$/'], 'now' => 'required|integer|min:0', 'tablet' => 'required|boolean', 'looks' => 'required|array|max:300',
            'looks.*.p' => ['required', 'string', 'max:300', 'regex:~^([a-z-]{1,20}|/(learn|teachers)(/.*)?)$~'], 'looks.*.at' => 'required|integer|min:0', 'looks.*.s' => 'required|integer|min:0|max:3600', 'looks.*.o' => 'required|boolean', 'looks.*.w' => 'nullable|string|max:1000',
        ]);
        DB::transaction(function () use ($data) {
            $last = DB::table('trips')->where('place', 'app')->where('code', Usage::code($data['v']))->latest('id')->lockForUpdate()->value('batch');
            // The answer did not reach the phone, and it sends the same again.
            if ($last === $data['b']) {
                return;
            }
            $people = [];
            foreach ($data['looks'] as $look) {
                $pass = $look['w'] ?? '';
                $ago = min(30 * 86400, max(0, intdiv($data['now'] - $look['at'], 1000)));
                Usage::sign('app', $data['v'], 'app:'.($look['p'][0] === '/' ? Usage::path($look['p']) : $look['p']), (int) $look['s'], (bool) $look['o'], $data['tablet'] ? 'tablet' : 'phone', $people[$pass] ??= self::person($pass), at: now()->subSeconds($ago));
            }
            DB::table('trips')->where('place', 'app')->where('code', Usage::code($data['v']))->latest('id')->limit(1)->update(['batch' => $data['b']]);
        });

        return response()->noContent();
    }

    /** The app crashed on somebody's phone, and tells it at its next start. */
    public function crash(Request $request): Response
    {
        AppCrash::tell($request->validate(['version' => ['required', 'string', 'max:40', 'regex:/^[\\w.+() -]+$/'], 'android' => 'required|string|max:20', 'phone' => 'required|string|max:80', 'trace' => 'required|string|max:6000']));

        return response()->noContent();
    }

    private static function person(?string $pass): ?string
    {
        $person = $pass ? rescue(fn () => Crypt::decryptString($pass), report: false) : null;

        return preg_match('/^[st]\d{1,18}$/', (string) $person) ? $person : null;
    }
}
