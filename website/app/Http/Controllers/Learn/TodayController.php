<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Staff\Learn\RoutineController;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Lesson;
use App\Models\Learn\Login;
use App\Models\Learn\Material;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Progress;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\AppApi;
use App\Support\Learn;
use App\Support\Local;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\View\View;

class TodayController extends Controller
{
    public function show(): View
    {
        $me = Learn::me();
        $subjects = Subject::of($me)->with('teachers')->withCount(['lessons' => fn ($q) => $q->open()])->get();
        $classes = ClassTime::days(ClassTime::of($me), today(), 1)->first();
        if ($me->isTeacher()) {
            $open = Question::of($me)->doesntHave('answers')->latest('id');
            $papers = Paper::seenBy($me)->where('state', 'sent')->orderBy('sent_at');

            return view('learn.teacher.today', ['first' => $papers->value('id'), 'subjects' => $subjects, 'classes' => $classes, 'papers' => $papers->count(), 'questions' => $open->limit(4)->get(), 'asked' => $open->toBase()->getCountForPagination()]);
        }

        Notice::remind($me);

        return view('learn.today', ['classes' => $classes, 'quizzes' => $me->shut('quiz') ? collect() : Quiz::waiting($me)->limit(3)->get(), 'tasks' => Task::waiting($me)->limit(5)->get(), 'next' => $me->shut('lesson') ? null : $this->next($me, $subjects), 'done' => Subject::progress($me, $subjects), 'materials' => Material::of($me)->latest('id')->limit(3)->get()]);
    }

    public function routine(Request $request): View
    {
        $from = RoutineController::week($request->query('from'));

        return view('learn.routine', ['from' => $from, 'days' => ClassTime::days(ClassTime::of(Learn::me()), $from, 7)]);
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
            // Without part payments it is the whole due or nothing.
            $payable = (int) ceil($fees->json('totals.payable', 0));
            $amount = $fees->json('online.partial_allowed', true) ? min($me->overdue, $payable) : $payable;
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
