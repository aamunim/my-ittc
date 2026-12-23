{{-- A quiz beside the page: how the trainees did, who took it, and who did not. --}}
@php
    use App\Support\Local; $n = fn ($x) => Local::digits($x); [$word, $colour] = $quiz->stage(); $most = max(1, $bands->max());
    $tabs = ['how' => __('How they did'), 'who' => __('Taken').' '.$n($attempts->count()), 'missing' => __('Not taken').' '.$n($missing->count())];
@endphp
<header><div><small class="subj {{ $quiz->subject->colour() }}"><i></i>{{ $quiz->subject->t('name') }}</small><h2>{{ $quiz->t('title') }}</h2><small>{{ collect([$quiz->batch?->label(), $quiz->about()])->filter()->join(', ') }}</small></div></header>
<div class="in" data-tabs>
    <form method="post" action="{{ route('staff.lms.quiz.flip', $quiz) }}" data-auto>@csrf<label class="onoff"><span class="switch"><input type="checkbox" name="on" value="1" @checked($quiz->is_published)></span><span><b>{{ __('Trainees see it') }}</b><small>{{ __('They get a notice when it is first given.') }}</small></span></label></form><p class="saved" data-said role="status"></p>
    <div class="ptabs" role="tablist">@foreach ($tabs as $key => $label)<button type="button" role="tab" data-tab="{{ $key }}" aria-selected="{{ $key === 'how' ? 'true' : 'false' }}">{{ $label }}</button>@endforeach</div>
    <section data-part="how">
        @if (! $done)<p class="muted">{{ __('Nobody has taken it yet.') }}</p>@else
            <p><b>{{ __('On average :n% right.', ['n' => $n((int) round($average))]) }}</b></p>
            <h3>{{ __('How many got how much') }}</h3>
            <ol class="hist">@foreach ($bands as $i => $of)<li><b>{{ $n($of) }}</b><i style="height:{{ round(110 * $of / $most) }}px"></i><small>{{ $n($i * 20) }}–{{ $n($i * 20 + 20) }}%</small></li>@endforeach</ol>
            <h3>{{ __('The hardest first') }}</h3>
            @foreach ($hard as $h)<div class="hq"><span>{{ $h['body'] }}</span><b>{{ $n($h['percent']) }}%</b><span class="meter"><i @class(['late' => $h['percent'] < 50]) style="width:{{ $h['percent'] }}%"></i></span></div>@endforeach
        @endif
    </section>
    <section data-part="who" hidden><ul class="people">@forelse ($attempts as $a)<li>@include('staff.lms.face', ['name' => $a->student->name, 'id' => $a->student_id])<span><a href="{{ route('staff.lms.student', $a->student) }}" data-pane>{{ $a->student->name }}</a><small>{{ __('Roll :code', ['code' => $n($a->student->code)]) }}</small></span>@if ($a->done_at)<b>{{ $a->outOf() }}</b>@else<em class="tag y">{{ __('Taking it now') }}</em>@endif</li>@empty<li><span class="muted">{{ __('Nobody has taken it yet.') }}</span></li>@endforelse</ul></section>
    <section data-part="missing" hidden><ul class="people">@forelse ($missing as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><a href="{{ route('staff.lms.student', $s) }}" data-pane>{{ $s->name }}</a><small>{{ __('Roll :code', ['code' => $n($s->code)]) }}</small></span></li>@empty<li><span class="muted">{{ __('All have taken it.') }}</span></li>@endforelse</ul></section>
</div>
<footer><a class="btn" href="{{ route('staff.lms.quiz', $quiz) }}"><x-icon name="pen"/>{{ __('Change') }}</a>@if ($attempts->isEmpty())<form method="post" action="{{ route('staff.lms.quiz.delete', $quiz) }}" data-ask="{{ __('Delete the quiz?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the quiz') }}</button></form>@endif</footer>
