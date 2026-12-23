{{-- How far the trainees have come in a subject, lesson by lesson. --}}
@extends('staff.layout')
@section('title', __('Where they stop').': '.$subject->t('name'))
@php use App\Support\{Local, Stops}; $n = fn ($x) => Local::digits($x); $all = $stops->all; $chapter = null; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.subject', $subject) }}">{{ $subject->t('name') }}</a></p>
    <div class="title"><div><h1>{{ __('Where they stop') }}</h1><p>{{ __('Which lessons the trainees opened and finished, and where they are now') }}</p></div></div>
    @if ($batches->count() > 1)<nav class="chips" aria-label="{{ __('Batch') }}"><a href="{{ route('staff.lms.subject.progress', $subject) }}" @unless ($batch) aria-current="true" @endunless>{{ __('All batches') }}</a>@foreach ($batches as $b)<a href="{{ route('staff.lms.subject.progress', [$subject, 'batch' => $b->id]) }}" @if ($b->is($batch)) aria-current="true" @endif>{{ $b->label() }}</a>@endforeach</nav>@endif
    @if ($stops->lessons->isEmpty() || ! $all)<p class="box">{{ $all ? __('No lesson is open yet.') : __('Nobody is in it yet.') }}</p>@else
        <div class="box lms split3 stops"><span><b>{{ $n($all - $stops->begun) }}</b>{{ __('have not begun') }}</span><span><b>{{ $n($stops->begun - $stops->done) }}</b>{{ __('are on the way') }}</span><span><b>{{ $n($stops->done) }}</b>{{ __('have finished all') }}</span></div>
        @if ($w = $stops->worst)<p class="strip r"><span><b>{{ __('Most have stopped at “:lesson”.', ['lesson' => $w->t('title')]) }}</b><span>{{ trans_choice(':n trainee did nothing new for :days days.|:n trainees did nothing new for :days days.', $w->stopped, ['n' => $n($w->stopped), 'days' => $n(Stops::DAYS)]) }} {{ __('See whether the lesson is too hard or too long.') }}</span></span><a class="btn line small" href="{{ route('staff.lms.subject', [$subject, 'lesson' => $w->id]) }}">{{ __('Open the lesson') }}</a></p>@endif
        <div class="box over"><table class="tbl stopt">
            <thead><tr><th>{{ __('Lesson') }}</th><th class="n">{{ __('Opened') }}</th><th class="n">{{ __('Finished') }}</th><th class="n">{{ __('Questions') }}</th><th>{{ __('Are here now') }}</th></tr></thead>
            <tbody>@foreach ($stops->lessons as $l)
                @if ($chapter !== $l->chapter_id)@php $chapter = $l->chapter_id; @endphp<tr class="chapt"><th colspan="5">{{ $l->chapter->t('title') }}</th></tr>@endif
                <tr><td><a href="{{ route('staff.lms.subject', [$subject, 'lesson' => $l->id]) }}"><b>{{ $l->t('title') }}</b></a><span class="meter"><i style="width:{{ round(100 * $l->finished / $all) }}%"></i></span></td>
                    <td class="n" data-l="{{ __('Opened') }}">{{ $n($l->opened) }}</td><td class="n" data-l="{{ __('Finished') }}">{{ $n($l->finished) }}</td><td class="n" data-l="{{ __('Questions') }}">{{ $n($l->asked) }}</td>
                    <td data-l="{{ __('Are here now') }}">@if ($l->here->isNotEmpty())<details class="more"><summary>{{ trans_choice(':n trainee|:n trainees', $l->here->count(), ['n' => $n($l->here->count())]) }}@if ($l->stopped) <em class="tag r">{{ __(':n stopped', ['n' => $n($l->stopped)]) }}</em>@endif</summary><ul>@foreach ($l->here->take(60) as $s)<li><a href="{{ route('staff.lms.student', $s) }}" data-pane>{{ $s->name }}</a> <small>{{ $s->since ? trans_choice(':n day ago|:n days ago', $s->since, ['n' => $n($s->since)]) : __('Today') }}</small></li>@endforeach</ul></details>@else–@endif</td></tr>
            @endforeach</tbody>
        </table></div>
        <p class="muted">{{ __('Someone is at the lesson after the last one they finished. They have stopped when they did nothing new in the subject for :n days.', ['n' => $n(Stops::DAYS)]) }}</p>
    @endif
@endsection
