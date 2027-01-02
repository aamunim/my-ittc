<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Staff\Learn\RoutineController;
use App\Models\Learn\Attempt;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Holiday;
use App\Models\Learn\Lesson;
use App\Models\Learn\Login;
use App\Models\Learn\Material;
use App\Models\Learn\Meet;
use App\Models\Learn\MeetFind;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Progress;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\AppApi;
use App\Support\Calendar;
use App\Support\ClassMoves;
use App\Support\Google;
use App\Support\GoogleEnded;
use App\Support\Learn;
use App\Support\Local;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

class TodayController extends Controller
{
    public function show(): View
    {
        $me = Learn::me();
        $subjects = Subject::of($me)->with('teachers')->withCount(['lessons' => fn ($q) => $q->open()])->get();
        $days = ClassTime::days($me->isTeacher() ? $me : ClassTime::of($me), today(), $me->isTeacher() ? 8 : 1);
        $classes = $days->first();
        if ($me->isTeacher()) {
            ClassMoves::mark($days);
            $open = Question::of($me)->doesntHave('answers')->latest('id');
            $papers = Paper::seenBy($me)->where('state', 'sent')->orderBy('sent_at')->orderBy('id');
            // The classes of today that have begun and whose roll is not called.
            $called = RollCall::whereIn('class_id', $classes->pluck('id'))->whereDate('day', today())->pluck('class_id');
            // One on Google Meet fills its own in, a while after it is over.
            $rooms = Google::ready() ? Meet::among($classes) : collect();
            $waits = fn ($c) => ($rooms[$c->link] ?? null)?->is_auto && now()->subMinutes(15)->format('H:i') < $c->ends_at;
            $rolls = $classes->filter(fn ($c) => ! $c->off && $c->starts_at <= now()->format('H:i') && ! $called->contains($c->id) && ! $waits($c))->values();

            return view('learn.teacher.today', ['later' => $this->undecided($me), 'finds' => MeetFind::of($me)->whereNull('answer')->with('meet')->get(),
                'ahead' => $days->skip(1)->flatMap(fn ($of, $date) => $of->reject(fn ($c) => $c->off)->each(fn ($c) => $c->on = $date))->take(3)->values(), 'ask' => $this->askGoogle($me, $classes), 'missing' => Learn::teachersAdd() ? Recording::missing($me)->whereIn('subject_id', $subjects->modelKeys())->values() : collect(), 'subjects' => $subjects, 'classes' => $classes, 'rolls' => $rolls, 'count' => $papers->count(), 'papers' => $papers->with('student', 'task')->limit(4)->get(),
                'questions' => $open->limit(3)->get(), 'asked' => $open->toBase()->getCountForPagination()]);
        }

        Notice::remind($me);
        $quizzes = $me->shut('quiz') ? collect() : Quiz::waiting($me)->get();
        $tasks = Task::waiting($me)->get();

        return view('learn.today', ['ask' => $me->feeAct() === 'lock' ? null : $this->askGoogle($me, $classes), 'classes' => $classes, 'quizzes' => $quizzes, 'tasks' => $tasks, 'next' => $me->shut('lesson') ? null : $this->next($me, $subjects), 'subjects' => $subjects,
            'done' => Subject::progress($me, $subjects), 'week' => $this->week($me), 'materials' => Material::of($me)->latest('id')->limit(3)->get(),
            'came' => RollCall::marks(fn ($q) => $q->where('x.student_id', $me->id)->whereDate('day', today()))->pluck('state', 'class_id'),
            // For the app's home.
            'here' => request()->expectsJson() ? RollCall::share($me) : null,
            'news' => request()->expectsJson() ? Notice::of($me)->whereNull('read_at')->latest('id')->first() : null]);
    }

    /** What to say over the page to one whose Google account is to be connected, for those with classes online. */
    private function askGoogle(Student|Teacher $me, Collection $classes): ?array
    {
        if (! Google::ready()) {
            return null;
        }
        $mine = GoogleAccount::of($me);
        $online = $me->isTeacher() ? $classes->contains(fn ($c) => ! $c->off && ($c->link || ! $c->room)) : Meet::whereIn('class_id', ClassTime::of($me)->select('id'))->exists();
        if ($mine ? ! $mine->hasEnded() : ! $online) {
            return null;
        }

        return ['kind' => 'say', 'tone' => 'y', 'title' => $mine ? __('Google has ended the connection') : __('Google is not connected'),
            'text' => $me->isTeacher() ? __('With it the link of a class is made here, and its attendance is filled in by itself.') : __('Connect it once, and your attendance is filled in by itself.'), 'press' => __('Connect Google'), 'to' => 'learn/online'];
    }

    /** The days of this week, and on which of them the trainee did something: [[day, bool], ...]. */
    private function week(Student $me): array
    {
        $from = RoutineController::week(null);
        $days = collect([[Progress::class, 'opened_at'], [Progress::class, 'done_at'], [Attempt::class, 'done_at'], [Paper::class, 'sent_at']])
            ->flatMap(fn ($w) => $w[0]::where('student_id', $me->id)->where($w[1], '>=', $from)->pluck($w[1]))->map(fn ($at) => $at->toDateString())->flip();

        return array_map(fn ($i) => [$day = $from->addDays($i), $days->has($day->toDateString())], range(0, 6));
    }

    /** The teacher's classes that are put off and have no new day yet. */
    private function undecided(Teacher $me): Collection
    {
        return ClassMove::whereNull('to_day')->whereDate('day', '>=', today()->subDays(ClassMoves::BACK))->orderBy('day')->get()
            ->map(fn ($m) => ($c = ClassMoves::find($m->class_id, $m->day->toDateString(), $me)) && ClassMoves::canMove($c, $m->day->toDateString()) ? $c : null)->filter()->values();
    }

    public function routine(Request $request): View
    {
        $from = RoutineController::week($request->query('from'));

        $me = Learn::me();
        $days = ClassTime::days($me->isTeacher() ? $me : ClassTime::of($me), $from, 7);

        return view('learn.routine', ['from' => $from, 'days' => $me->isTeacher() ? ClassMoves::mark($days) : $days, 'holidays' => Holiday::between(today(), today()->addDays(60))->get()]);
    }

    /** A teacher's own link for a class of the routine: of every week, or of this day only. */
    public function link(Request $request, int $class, string $date): View|RedirectResponse
    {
        $day = Calendar::day($date);
        $one = $day ? ClassTime::days(Learn::me(), $day, 1)->first()->firstWhere('id', $class) : null;
        abort_if(! $one?->takesLink($date), 404);
        $class = ClassTime::findOrFail($class);
        // One who stands in has the class on this day only.
        $free = ! $class->on_day && ! $one->cover;
        $mine = Google::ready() ? GoogleAccount::of(Learn::me()) : null;
        $can = $mine && ! $mine->hasEnded();
        $meet = Google::ready() ? Meet::at($one->link) : null;
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-link', ['class' => $one, 'google' => Google::ready(), 'can' => $can, 'meet' => $meet, 'how' => $meet || ($can && ! $one->link) ? 'meet' : 'own', 'day' => $day, 'for' => $class->links()->whereDate('day', $day)->exists() ? 'day' : 'week',
                'about' => collect([$one->subject->t('name'), $one->batch?->label(), Learn::day($day).' '.Local::shortDate($day), ClassTime::time($one->starts_at)])->filter()->join(', '),
                'choices' => $free ? [['week', __('Every week, until it is changed')], ['day', __('Only :day', ['day' => Local::shortDate($day)])]] : [],
                'note' => $free ? null : __('It is for this day only.')]);
        }
        $how = Google::ready() && $request->input('how') === 'meet';
        if ($how) {
            $for = $request->validate(['for' => [$free ? 'required' : 'nullable', Rule::in(['week', 'day'])]], [], ['for' => __('For which days')])['for'] ?? 'day';
            if (! $meet) {
                if (! $can) {
                    return back()->withInput()->withErrors(['how' => __('Please connect your Google account first.')]);
                }
                // Pressed twice, one room is made.
                $meet = Google::try(fn () => Cache::lock("learn-meet-make-$class->id", 60)->block(30, fn () => Meet::at($class->fresh()->link) ?? Meet::create(Google::room($mine) + ['class_id' => $class->id, 'teacher_id' => $mine->teacher_id])));
                if (! $meet instanceof Meet) {
                    return $meet;
                }
            }
            $records = $request->boolean('record');
            if ($records !== (bool) $meet->is_recorded) {
                // The room is there in any case; only its teacher's account can change it.
                $alone = Google::try(fn () => Google::record($meet->account() ?? throw new GoogleEnded, $meet->space, $records), fn (string $why) => $why);
                $said = is_string($alone) ? $alone : ($records && ! $alone ? __('Google does not start the recording by itself with this account. Press Record in Google Meet; it is still brought here.') : null);
                is_string($alone) || $meet->is_recorded = $records;
            }
            $meet->fill(['is_auto' => $request->boolean('auto')])->save();
            $request->merge(['link' => $meet->link, 'for' => $for]);
        }
        // What Meet and Zoom copy is a whole invitation, or an address without its https://.
        $given = is_string($given = $request->input('link')) ? trim($given) : '';
        $given = preg_match('~https://[^\s<>"]+~i', $given, $m) ? rtrim($m[0], '.,)') : (preg_match('~^[a-z\d-]+(\.[a-z\d-]+)+/\S+$~i', $given) ? "https://$given" : $given);
        $request->merge(['link' => $given === '' ? null : $given]);
        $data = $request->validate(['link' => 'nullable|string|max:500|url:https', 'for' => [$free ? 'required' : 'nullable', Rule::in(['week', 'day'])]], [], ['link' => __('Link of the online class'), 'for' => __('For which days')]);
        $link = $data['link'] ?? null;
        if ($class->on_day || ($free && $data['for'] === 'week')) {
            $class->update(['link' => $link]);
            $class->links()->whereDate('day', $day)->delete();
        } elseif ($link === $class->link) {
            $class->links()->whereDate('day', $day)->delete();
        } else {
            ($class->links()->whereDate('day', $day)->first() ?? $class->links()->make(['day' => $day]))->fill(['link' => $link])->save();
        }

        return redirect()->route('learn.routine', ['from' => $day->toDateString()])->with(isset($said) ? ['notice' => $said] : [])->with('ok', $how ? __('The Meet link is ready.') : ($link ? __('The link is saved.') : __('The class is not online now.')));
    }

    /** Where to go on: the lesson last opened and not finished, or the first that is not. */
    private function next(Student $me, Collection $subjects): ?Lesson
    {
        $left = fn () => Lesson::open()->with('chapter.subject')->whereHas('chapter', fn ($q) => $q->whereIn('subject_id', $subjects->modelKeys()))
            ->whereDoesntHave('progress', fn ($q) => $q->where('student_id', $me->id)->whereNotNull('done_at'));
        $last = Progress::where('student_id', $me->id)->whereNotNull('opened_at')->whereNull('done_at')->whereIn('lesson_id', $left()->select('learn_lessons.id'))->latest('opened_at')->first();

        return $last ? $left()->find($last->lesson_id) : $left()->join('learn_chapters as c', 'c.id', '=', 'learn_lessons.chapter_id')->join('learn_subjects as s', 's.id', '=', 'c.subject_id')
            ->orderBy('s.position')->orderBy('s.id')->orderBy('c.position')->orderBy('c.id')->orderBy('learn_lessons.position')->orderBy('learn_lessons.id')->first('learn_lessons.*');
    }

    /** Opens the gateway's page for what is overdue, as the app does. */
    public function pay(Request $request, AppApi $api): View|RedirectResponse
    {
        $me = Learn::me();
        $token = Login::findOrFail($request->session()->get('learn')['login'])->access_token;
        try {
            $fees = $api->call('GET', "/students/$me->ittc_id/fees", token: $token);
            $me->setFees($fees->json('installments') ?? [], $fees->json('totals.balance'));
            // To the paisa: the server takes whole instalments only, unless the office allowed another amount.
            $late = collect($fees->json('installments') ?? [])->where('status', 'overdue')->sum(fn ($i) => max(0, (float) ($i['balance'] ?? 0)));
            $amount = round(min($late, (float) $fees->json('totals.payable', 0)), 2);
            $amount = $amount == (int) $amount ? (int) $amount : $amount;
            if ($fees->successful() && $amount <= 0) {
                $me->save();

                return redirect()->route('learn.today')->with('notice', __('Nothing is overdue now.'));
            }
            $answer = $api->call('POST', "/students/$me->ittc_id/pay", ['amount' => $amount], $token);
        } catch (ConnectionException $e) {
            report($e);
            $answer = null;
        }
        $url = $answer?->json('checkout_url');
        if (! is_string($url) || ! str_starts_with($url, 'https://')) {
            return back()->with('notice', $answer?->json('error.code') === 'online_disabled'
                ? __('Paying online is off now. Please pay at the office.')
                : __('The payment page did not open. Please try again, or pay in the MY ITTC app or at the office.'));
        }

        return view('learn.pay', ['url' => $url, 'amount' => Local::money($amount)]);
    }
}
