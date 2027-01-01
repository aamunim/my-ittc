<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Http\Middleware\PageLanguage;
use App\Models\Learn\Holiday;
use App\Models\Learn\Login;
use App\Models\Learn\Notice;
use App\Models\Learn\Phone;
use App\Models\Learn\Post;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use App\Support\AppApi;
use App\Support\Learn;
use App\Support\LearnSync;
use App\Support\StaffAuth;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * The MY ITTC app's door to the LMS. It shows its pages with the trainee's own sign-in to the app:
 * the app sends its token, and gets an address that opens the LMS once, within two minutes.
 */
class AppController extends Controller
{
    /** Is the LMS open? For the teachers' way in on the app's first page. */
    public function state(): JsonResponse
    {
        return response()->json(['open' => $this->open()]);
    }

    public function enter(Request $request, AppApi $api): JsonResponse
    {
        $token = (string) $request->bearerToken();
        $id = (string) $request->input('student');
        abort_unless($token !== '' && strlen($token) < 5000 && Str::isUuid($id), 422);
        if (! $this->open()) {
            return response()->json(['open' => false]);
        }
        try {
            $home = $api->call('GET', "/home?student=$id", token: $token);
        } catch (ConnectionException $e) {
            report($e);
            abort(503);
        }
        abort_if(in_array($home->status(), [401, 403]), 401);
        abort_unless($home->successful(), 503);
        abort_unless($home->json('student_id') === $id, 401);
        // The app may ask twice at once: the trainee is still written down only once.
        $student = Cache::lock("learn-enter-$id", 20)->block(10, fn () => LearnSync::fromApp($home->json()));
        if (! $student?->is_active || ! Learn::lets($student)) {
            return response()->json(['open' => false]);
        }
        // The app's sign-in is renewed by the app itself, so only its short-lived token is kept.
        $login = ['access_token' => $token, 'refresh_token' => '', 'expires_at' => self::ends($token), 'checked_at' => now()];
        $student->logins()->where('is_app', true)->get()->each->update($login);
        $ticket = Str::random(48);
        Cache::put('learn-ticket-'.hash('sha256', $ticket), ['student' => $student->id, 'token' => encrypt($token)], 120);

        $start = route('learn.app.start', $ticket);
        PageLanguage::set($request->boolean('bangla'));
        Phone::keep($request, $student);
        Post::sendDue();
        Holiday::tellDue();
        Notice::remind($student);

        return response()->json(['open' => true, 'start' => $start] + $this->since($student, $request));
    }

    /** The way to the teacher's part for somebody signed in to staff attendance, when the office joined the two. */
    public function teacher(Request $request, AppApi $api): JsonResponse
    {
        $token = (string) $request->bearerToken();
        abort_unless($token !== '' && strlen($token) < 5000, 422);
        try {
            $who = $api->call('POST', '/attendance/me', token: $token);
        } catch (ConnectionException $e) {
            report($e);
            abort(503);
        }
        abort_if(in_array($who->status(), [401, 403]), 401);
        abort_unless($who->successful(), 503);

        return response()->json(self::door(...(Teacher::ofAttendance((array) $who->json('data')) ?? [null])));
    }

    /** The same for somebody signed in to Staff only. */
    public function teacherOfStaff(): JsonResponse
    {
        return response()->json(self::door(Teacher::ofStaff(session('staff.email'))) + ['page' => 'office.teacher', 'csrf' => csrf_token()])->header('Cache-Control', 'no-store, private');
    }

    private static function door(?Teacher $teacher, string $by = 'staff'): array
    {
        if (! $teacher || Learn::state() === 'off' || ! StaffAuth::ready()) {
            return ['open' => false];
        }
        $ticket = Str::random(48);
        Cache::put('learn-ticket-'.hash('sha256', $ticket), ['teacher' => $teacher->login($by)], 120);

        return ['open' => true, 'start' => route('learn.app.start', $ticket)];
    }

    /** A teacher's news for the phone's notifications: with the sign-in of the pages themselves. */
    public function news(Request $request): JsonResponse
    {
        Phone::keep($request, Learn::me());

        return response()->json(['open' => true] + $this->since(Learn::me(), $request));
    }

    /** What is new after the last one the phone told, and not read yet. "page" is for apps that know the teachers' repository; older ones open "url". */
    private function since(Student|Teacher $who, Request $request): array
    {
        $news = ! $who->isTeacher() && $who->feeAct() === 'lock' ? collect() : Notice::of($who)->where('id', '>', $request->integer('after'))->whereNull('read_at')->latest('id')->limit(5)->get();

        return ['news' => $news->map(fn ($n) => ['id' => $n->id, 'text' => $n->words(), 'url' => $n->kind === 'slides' ? route('learn.notices') : $n->url()] + ($n->kind === 'slides' ? ['page' => 'teachers/'.$n->data['go'][1]] : []))->values(), 'newest' => (int) Notice::of($who)->max('id')];
    }

    /** Opens the LMS in the app, at the page asked for. */
    public function start(Request $request, string $ticket): RedirectResponse
    {
        $of = Learn::inApp() ? Cache::pull('learn-ticket-'.hash('sha256', $ticket)) : null;
        if (isset($of['teacher'])) {
            $request->session()->regenerate();
            $request->session()->put('learn', $of['teacher']);

            return redirect()->route('learn.today');
        }
        $student = $of ? Student::find($of['student']) : null;
        if (! $student) {
            return redirect()->route('learn.login');
        }
        $token = decrypt($of['token']);
        Login::where('checked_at', '<', now()->subDays(60))->delete();
        $login = Login::create(['student_id' => $student->id, 'is_app' => true, 'access_token' => $token, 'refresh_token' => '', 'expires_at' => self::ends($token), 'checked_at' => now()]);
        $request->session()->regenerate();
        $request->session()->put('learn', ['role' => 'student', 'id' => $student->id, 'login' => $login->id]);
        // Only a page of the LMS, whatever the address says.
        $to = (string) $request->query('to');

        return redirect()->to(preg_match('~^(?:bn/)?learn(?:/[a-z0-9/-]*)?(?:\?[\w=&%.-]*)?$~', $to) && ! str_contains($to, '//') ? url($to) : route('learn.today'));
    }

    private function open(): bool
    {
        return Learn::state() !== 'off' && StaffAuth::ready();
    }

    /** When the token runs out, as it says itself. */
    private static function ends(string $token): CarbonImmutable
    {
        $claims = json_decode((string) base64_decode(strtr(explode('.', $token)[1] ?? '', '-_', '+/')), true);
        $end = is_numeric($claims['exp'] ?? null) ? CarbonImmutable::createFromTimestamp((int) $claims['exp']) : now()->toImmutable()->addMinutes(30);

        return $end->min(now()->addDay());
    }
}
