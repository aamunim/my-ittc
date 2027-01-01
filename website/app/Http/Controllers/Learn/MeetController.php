<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Http\Middleware\PageLanguage;
use App\Models\Learn\ClassTime;
use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Meet;
use App\Models\Learn\MeetDay;
use App\Models\Learn\MeetGuest;
use App\Models\Learn\Notice;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use App\Support\Calendar;
use App\Support\Google;
use App\Support\GoogleEnded;
use App\Support\Learn;
use App\Support\Local;
use App\Support\MeetRoll;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

/**
 * Classes on Google Meet: connecting a Google account, who is in now, and what was counted.
 * Its pages are made of blocks (learn.blocks), which the website and the app both draw: what changes here needs no new app.
 */
class MeetController extends Controller
{
    // ---- the Google account

    public function online(): View
    {
        abort_unless(Google::ready(), 404);
        $me = Learn::me();
        $mine = GoogleAccount::of($me);
        $connect = ['press' => __('Connect Google'), 'send' => 'learn/online', 'web' => route('learn.online.go')];
        $blocks = match (true) {
            ! $mine => [['kind' => 'say', 'title' => __('Connect your Google account'), 'text' => $me->isTeacher() ? __('Once. Then the link of a class on Google Meet is made here, and its attendance is filled in by itself.') : __('Once, before your first online class. Then your attendance is filled in by itself.')] + $connect],
            $mine->hasEnded() => [['kind' => 'say', 'tone' => 'y', 'title' => __('Google has ended the connection'), 'text' => __('Connect it again, or the attendance of your classes cannot be filled in.')] + $connect],
            default => [['kind' => 'say', 'tone' => 'g', 'title' => __('Google is connected'), 'text' => $mine->name]],
        };
        $row = fn ($title, $sub) => compact('title', 'sub');
        $blocks[] = ['kind' => 'rows', 'title' => __('What the college gets'), 'rows' => $me->isTeacher() ? [
            $row(__('Your Google name and ID'), __('To know it is you in the class')), $row(__('Leave to make Meet links'), __('Only for the classes you choose')), $row(__('Who joined and when'), __('Only in classes whose link was made here')),
        ] : [$row(__('Your Google name and ID'), __('To know it is you in the class')), $row(__('When you join and leave'), __('Only in classes of the college'))]];
        $blocks[] = ['kind' => 'rows', 'title' => __('What it never gets'), 'rows' => [$row(__('Your password, mail and photos'), __('Google does not give them to us'))]];
        if ($me->isTeacher()) {
            $blocks[] = ['kind' => 'rows', 'title' => __('To give recordings by themselves'), 'rows' => [
                $row(__('1. An account that may record'), __('Google Meet does not record with free Gmail. It needs a plan of Google One or Workspace that has recording.')),
                $row(__('2. Share the folder once'), __('In Google Drive: My Drive, Meet Recordings, Share, Anyone with the link, Viewer. The folder is there after your first recording.')),
                $row(__('3. Turn it on for the class'), __('Class routine, the link of the class: “Record it by itself”.')),
            ]];
        }
        if ($mine) {
            $blocks[] = ['kind' => 'press', 'text' => __('Disconnect'), 'send' => 'learn/online/drop', 'quiet' => true,
                'sure' => $me->isTeacher() ? __('The links you made stay, but no attendance comes from them any more.') : __('Your attendance in online classes cannot be filled in any more.')];
        }

        return self::page(__('Online classes'), __('Google account'), $blocks);
    }

    /** The address of Google's page, for the app: it opens it in the phone's browser. */
    public function connect(Request $request): JsonResponse|RedirectResponse
    {
        abort_unless(Google::ready(), 404);

        return $request->expectsJson() ? response()->json(['open' => Google::ask(Learn::me())])->header('Cache-Control', 'no-store, private') : redirect()->route('learn.online.go');
    }

    /** The same on the website: a form may not lead to another site. */
    public function go(): RedirectResponse
    {
        abort_unless(Google::ready(), 404);

        return redirect()->away(Google::ask(Learn::me()));
    }

    public function drop(): RedirectResponse
    {
        if ($mine = GoogleAccount::of(Learn::me())) {
            Google::revoke($mine);
            $mine->delete();
        }

        return redirect()->route('learn.online')->with('ok', __('Disconnected.'));
    }

    /** Back from Google, perhaps in a browser where nobody is signed in to the LMS. */
    public function back(Request $request): View|RedirectResponse
    {
        $word = $request->query('state');
        $asked = is_string($word) ? Google::asked($word) : null;
        $who = $asked ? self::who($asked) : null;
        PageLanguage::set((bool) ($asked['bangla'] ?? false));
        if (! $who || ! Google::ready()) {
            return self::told(__('This page is too old. Please press “Connect Google” again.'));
        }
        $code = $request->query('code');
        try {
            $account = is_string($code) ? Google::account($code, $who->isTeacher()) : null;
        } catch (ConnectionException|RequestException $e) {
            report($e);

            return self::told(__('Google did not answer. Please try again in a while.'));
        }
        if (! $account) {
            return self::told($who->isTeacher() ? __('Not connected: Google was not allowed everything. Please try again and tick every box.') : __('Not connected: Google was not allowed it. Please try again.'));
        }
        $signed = $request->session()->get('learn');
        if (($signed['id'] ?? null) === $who->id && ($signed['role'] ?? null) === ($who->isTeacher() ? 'teacher' : 'student')) {
            $wrong = self::keep($who, $account);

            return redirect()->route('learn.online')->with($wrong ? 'notice' : 'ok', $wrong ?? __('Google is connected.'));
        }
        // From the app: whoever has this browser sees whose it will be, before it is.
        $ticket = Str::random(48);
        Cache::put('learn-google-join-'.hash('sha256', $ticket), encrypt($asked + ['account' => $account]), 600);

        return view('learn.google', ['me' => null, 'ticket' => $ticket, 'name' => $account['name'], 'who' => $who]);
    }

    public function join(Request $request): View
    {
        $ticket = $request->input('ticket');
        $kept = is_string($ticket) ? Cache::pull('learn-google-join-'.hash('sha256', $ticket)) : null;
        $kept = $kept ? decrypt($kept) : null;
        $who = $kept ? self::who($kept) : null;
        PageLanguage::set((bool) ($kept['bangla'] ?? false));
        if (! $who) {
            return self::told(__('This page is too old. Please press “Connect Google” again.'));
        }
        $wrong = self::keep($who, $kept['account']);

        return self::told($wrong ?? __('Google is connected. You can close this page and go back to the app.'), ! $wrong);
    }

    private static function who(array $asked): Student|Teacher|null
    {
        $who = $asked['teacher'] ? Teacher::find($asked['id']) : Student::find($asked['id']);

        return $who?->is_active ? $who : null;
    }

    private static function told(string $words, bool $fine = false): View
    {
        return view('learn.google', ['me' => null, 'ticket' => null, 'words' => $words, 'fine' => $fine]);
    }

    /** The account is theirs from now on, in place of the one before. Null, or why not. */
    private static function keep(Student|Teacher $who, array $account): ?string
    {
        return Cache::lock('learn-google-keep', 20)->block(10, function () use ($who, $account) {
            $there = GoogleAccount::firstWhere('google_id', $account['google_id']);
            $of = $who->isTeacher() ? 'teacher_id' : 'student_id';
            // What a teacher guessed gives way to who signs in with it.
            if ($there && ! $there->is_matched && $who->id !== $there->$of) {
                return __('This Google account is already connected by someone else. Please choose your own.');
            }
            $new = DB::transaction(function () use ($who, $account, $there, $of) {
                $there?->delete();
                GoogleAccount::of($who)?->delete();

                return GoogleAccount::create($account + [$of => $who->id]);
            });
            $who->isTeacher() || MeetRoll::connected($new);

            return null;
        });
    }

    // ---- a teacher's

    /** Who is in the class now. */
    public function live(int $class, string $date): View
    {
        [$class, $meet] = self::room($class, $date);
        $day = $class->stands($date);
        $guests = Google::try(fn () => collect(Google::guests($meet->account() ?? throw new GoogleEnded, $meet->space, today()->toImmutable(), today()->addDay()->toImmutable(), false)), fn (string $why) => $why);
        $top = collect([$class->subject->t('name'), $class->batch?->label()])->filter()->join(', ');
        if (is_string($guests)) {
            return self::page(__('Who is in'), $top, [['kind' => 'say', 'tone' => 'y', 'title' => $guests, 'text' => null, 'press' => __('Google account'), 'to' => 'learn/online']]);
        }
        $known = GoogleAccount::whereIn('google_id', $guests->pluck('who'))->get()->keyBy('google_id');
        $guests = $guests->reject(fn ($g) => $known[$g['who']]?->teacher_id ?? false);
        $of = $guests->groupBy(fn ($g) => $known[$g['who']]?->student_id ?? 0);
        $students = $class->subject->studying()->when($class->batch_id, fn ($q) => $q->where('batch_id', $class->batch_id))->orderBy('code')->get();
        $here = $students->filter(fn ($s) => $of->get($s->id)?->contains('in', true));
        $left = $students->filter(fn ($s) => $of->has($s->id))->diff($here);
        $out = $students->diff($here)->diff($left);
        $joined = GoogleAccount::whereIn('student_id', $out->modelKeys())->pluck('student_id')->flip();
        $clock = fn ($s) => MeetDay::clock(max($of[$s->id]->flatMap->parts->map(fn ($p) => $p[1])->all()));

        return self::page(__('Who is in'), $top, [
            ['kind' => 'counts', 'items' => [['n' => Local::digits($here->count()), 'name' => __('In now')], ['n' => Local::digits($left->count()), 'name' => __('Left')], ['n' => Local::digits($out->count()), 'name' => __('Not in')]]],
            ...$guests->isEmpty() ? [['kind' => 'say', 'title' => $day->past ? __('Nobody is in it.') : __('Nobody has joined yet.'), 'text' => null]] : [],
            ['kind' => 'rows', 'title' => __('Not in'), 'rows' => [
                ...$left->map(fn ($s) => ['title' => $s->name, 'sub' => __('Left at :at', ['at' => $clock($s)]), 'tag' => __('Left'), 'tone' => 'b'])->values(),
                ...$out->map(fn ($s) => ['title' => $s->name, 'sub' => $joined->has($s->id) ? __('Did not join yet') : __('Has not connected Google'), 'tag' => __('Not in'), 'tone' => 'r'])->values(),
            ]],
            ['kind' => 'rows', 'title' => __('Not known'), 'rows' => ($of->get(0) ?? collect())->map(fn ($g) => ['title' => $g['name'] ?: __('No name'), 'sub' => __('You can say who it is when the class is over.'), 'tag' => $g['in'] ? __('In now') : __('Left'), 'tone' => $g['in'] ? 'y' : ''])->values()->all()],
            ['kind' => 'rows', 'title' => __('In now'), 'rows' => $here->map(fn ($s) => ['title' => $s->name, 'sub' => Local::digits($s->code), 'tag' => __('In now'), 'tone' => 'g'])->values()->all()],
            ['kind' => 'press', 'text' => __('Back to Meet'), 'open' => $meet->link, 'quiet' => true],
            ['kind' => 'press', 'text' => __('End the class'), 'send' => "learn/routine/$class->id/$date/live", 'sure' => __('Everyone leaves the meeting, and the attendance is filled in.')],
        ], 60);
    }

    /** Ends the class for everyone and fills in its roll. */
    public function end(int $class, string $date): RedirectResponse
    {
        [$class, $meet] = self::room($class, $date);

        return Google::try(function () use ($class, $meet, $date) {
            Google::end($meet->account() ?? throw new GoogleEnded, $meet->space);
            $one = $meet->is_auto ? MeetRoll::read($class, $meet, $date) : null;

            return redirect()->route('learn.call', [$class->id, $date])->with('ok', $one?->roll_call_id ? __('The class is over, and its attendance is filled in.') : __('The class is over. Please look at its attendance.'));
        });
    }

    /** The class of this teacher today, and its room here. */
    private static function room(int $class, string $date): array
    {
        $day = Calendar::day($date);
        $class = $day?->isToday() && Google::ready() ? ClassTime::days(Learn::me(), $day, 1)->first()->firstWhere('id', $class) : null;
        $meet = $class && ! $class->off ? Meet::at($class->link) : null;
        abort_unless((bool) $meet, 404);

        return [$class, $meet];
    }

    /** Someone Google knew only by a name: who it is. */
    public function guest(Request $request, int $id): View|RedirectResponse
    {
        $guest = MeetGuest::where('is_teacher', false)->with('meeting.subject')->findOrFail($id);
        $one = $guest->meeting;
        $class = ClassTime::days(Learn::me(), $one->day, 1)->first()->firstWhere('id', $one->class_id);
        abort_unless((bool) $class, 404);
        $students = $class->subject->studying()->when($class->batch_id, fn ($q) => $q->where('batch_id', $class->batch_id))->orderBy('code')->get();
        // Those who were not seen first.
        $seen = $one->guests->pluck('student_id')->filter()->flip();
        $students = $students->sortBy(fn ($s) => $seen->has($s->id) ? 1 : 0)->values();
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-guest', ['guest' => $guest, 'class' => $class, 'day' => $one->day, 'is' => $guest->is_out ? 'none' : (string) $guest->student_id,
                'about' => __('In the class: :about', ['about' => MeetDay::about($guest->within())]),
                'choices' => [...$students->map(fn ($s) => [(string) $s->id, "$s->name, ".Local::digits($s->code).($seen->has($s->id) && $s->id !== $guest->student_id ? ' ('.__('was in it already').')' : '')]), ['none', __('Not one of us, leave it out')]]]);
        }
        $is = $request->input('is');
        $student = $students->firstWhere('id', (int) $is);
        if (! $student && $is !== 'none') {
            return back()->withInput()->withErrors(['is' => __('Please choose who it is.')]);
        }
        MeetRoll::match($guest, $student);

        return redirect()->route('learn.call', [$class->id, $one->day->toDateString()])->with('ok', $student && $guest->is_signed_in ? __('Saved. :name is known from now on.', ['name' => $student->name]) : __('Saved.'));
    }

    // ---- a trainee's

    /** What was counted of me in one class. */
    public function came(int $id): View
    {
        $me = Learn::me();
        $one = self::mine($id);
        $parts = $one->partsOf($me->id);
        $state = RollCall::marks(fn ($q) => $q->whereKey($one->roll_call_id)->where('x.student_id', $me->id))->value('state');
        $byHand = $one->call->changes()->where('student_id', $me->id)->where('who', '!=', MeetRoll::WHO)->exists();
        $min = fn (array $of) => Local::digits((int) round(MeetDay::seconds($of) / 60));
        $sent = Notice::where('once', self::word($one))->exists();

        return self::page($one->subject->t('name'), Local::date($one->day), array_values(array_filter([
            ['kind' => 'sum', 'title' => __(':n of :all min', ['n' => $min($parts), 'all' => Local::digits($one->length())]), 'tag' => RollCall::names()[$state] ?? null, 'tone' => ['p' => 'g', 'l' => 'y', 'a' => 'r', 'v' => 'b'][$state] ?? '',
                'text' => $byHand ? __('Your teacher set this mark.') : ($parts ? __('Filled in from Google Meet.') : (GoogleAccount::of($me) ? __('You did not join this class with your Google account.') : __('Google is not connected, so nobody knew you were there.'))),
                'parts' => $one->strip($parts), 'from' => MeetDay::clock($one->from->getTimestamp()), 'till' => MeetDay::clock($one->till->getTimestamp())],
            ['kind' => 'rows', 'title' => __('When you were in'), 'rows' => array_map(fn ($p) => ['title' => __(':from to :to', ['from' => MeetDay::clock($p[0]), 'to' => MeetDay::clock($p[1])]), 'sub' => __(':n min', ['n' => $min([$p])])], $parts)],
            ['kind' => 'rows', 'title' => __('How it is counted'), 'rows' => [
                ['title' => __('Here'), 'sub' => __('In the class for at least :n% of it', ['n' => Local::digits(MeetRoll::need())])],
                ['title' => __('Late'), 'sub' => __('Joined more than :n min after it began', ['n' => Local::digits(MeetRoll::late())])],
            ]],
            $sent ? ['kind' => 'say', 'tone' => 'g', 'title' => __('Your teacher has your message.'), 'text' => null] : ['kind' => 'press', 'text' => __('This is not right'), 'send' => "learn/attendance/online/$one->id", 'quiet' => true, 'sure' => __('Your teacher is asked to look at your attendance.')],
        ])));
    }

    /** "This is not right": the teacher is told, once. */
    public function doubt(int $id): RedirectResponse
    {
        $one = self::mine($id);
        $me = Learn::me();
        $class = $one->class_id ? ClassTime::days(ClassTime::whereKey($one->class_id), $one->day, 1)->first()->first() : null;
        $class && Notice::nudge('teacher', $class->takers()->pluck('id'), 'doubt', ['name' => [$me->name, $me->name], 'day' => $one->day->toDateString(), 'go' => ['call', $class->id, $one->day->toDateString()]], self::word($one));

        return redirect()->route('learn.came', $one->id)->with($class ? 'ok' : 'notice', $class ? __('Sent to your teacher.') : __('This class is no more in the routine. Please tell your teacher.'));
    }

    private static function mine(int $id): MeetDay
    {
        return MeetDay::whereHas('call.students', fn ($q) => $q->whereKey(Learn::me()->id))->with('subject', 'guests', 'call')->findOrFail($id);
    }

    private static function word(MeetDay $one): string
    {
        return "doubt-$one->id-".Learn::me()->id;
    }

    // ----

    /** @param  int|null  $again  the page is asked for again after so many seconds */
    private static function page(string $title, ?string $sub, array $blocks, ?int $again = null): View
    {
        // A list without rows is not there.
        return view('learn.blocks', ['title' => $title, 'sub' => $sub, 'blocks' => array_values(array_filter($blocks, fn ($b) => $b['kind'] !== 'rows' || $b['rows'])), 'again' => $again]);
    }
}
