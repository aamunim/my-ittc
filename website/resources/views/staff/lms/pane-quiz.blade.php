{{-- A quiz beside the page: how the trainees did, who took it, and who did not. --}}
@php
    use App\Support\Local; $n = fn ($x) => Local::digits($x); [$word, $colour] = $quiz->stage(); $most = max(1, $bands->max());
    $tabs = ['how' => __('How they did'), 'who' => __('Taken').' '.$n($attempts->count()), 'missing' => __('Not taken').' '.$n($missing->count()), 'more' => trim(__('More time').' '.($quiz->extensions->count() ? $n($quiz->extensions->count()) : ''))];
    $may = $attempts->filter(fn ($a) => $a->done_at && ! $a->mayRepeat());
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
            @foreach ($hard as $h)<div class="hq"><span>{{ $h['body'] }}</span><b>{{ $n($h['percent']) }}%</b><span class="meter"><i @class(['late' => $h['percent'] < 50]) style="width:{{ $h['percent'] }}%"></i></span>@if ($why = $odd->get($h['id']))<small class="odd"><em class="tag r">{{ __('Look again') }}</em> {{ $why }} <a href="{{ route('staff.lms.bank.question', [$quiz->subject_id, $h['id']]) }}" data-pane>{{ __('Open the question') }}</a></small>@endif</div>@endforeach
        @endif
    </section>
    <section data-part="more" hidden>@include('staff.lms.more', ['of' => $quiz, 'to' => route('staff.lms.quiz.more', $quiz)])</section>
    <section data-part="who" hidden>
        @if ($may->isNotEmpty())<details class="more"><summary>{{ __('Let someone take it again') }}</summary><form class="care" method="post" action="{{ route('staff.lms.quiz.again', $quiz) }}" data-send="stay">@csrf
            <div class="in"><label class="fld"><span>{{ __('Trainee') }}</span><select name="attempt" required><option value="">{{ __('Choose') }}</option>@foreach ($may->sortBy(fn ($a) => $a->student->code) as $a)<option value="{{ $a->id }}">{{ $n($a->student->code) }}, {{ $a->student->name }}: {{ $a->outOf() }}</option>@endforeach</select></label>
                <label class="fld"><span>{{ __('Until') }}</span><input type="datetime-local" name="again_until" value="{{ $quiz->closes_at->max(now()->addDay()->setTime(20, 0))->format('Y-m-d\TH:i') }}" required></label>
                <button class="btn">{{ __('Let them take it again') }}</button>
                <p class="muted">{{ __('The result they have stays until they begin. Then the new one takes its place, whether better or not. They may have seen the right answers of the first time.') }}</p></div>
        </form></details>@endif
        <ul class="people">@forelse ($attempts as $a)<li>@include('staff.lms.face', ['name' => $a->student->name, 'id' => $a->student_id])<span><a href="{{ route('staff.lms.student', $a->student) }}" data-pane>{{ $a->student->name }}</a><small>{{ collect([__('Roll :code', ['code' => $n($a->student->code)]), isset($past[$a->student_id]) ? __('Taken again. Before: :score', ['score' => $past[$a->student_id]->map->outOf()->join(', ')]) : null])->filter()->join('. ') }}</small>@if ($a->mayRepeat())<small><em class="tag b">{{ __('May take it again until :at', ['at' => App\Models\Learn\Quiz::at($a->again_until)]) }}</em></small>@endif</span>@if ($a->mayRepeat())<form method="post" action="{{ route('staff.lms.again.delete', $a) }}" data-ask="{{ __('Take this back? The result stays as it is.') }}">@csrf @method('DELETE')<button class="ib" aria-label="{{ __('Take back') }}"><x-icon name="bin"/></button></form>@endif @if ($a->done_at)<b>{{ $a->outOf() }}</b>@else<em class="tag y">{{ __('Taking it now') }}</em>@endif</li>@empty<li><span class="muted">{{ __('Nobody has taken it yet.') }}</span></li>@endforelse</ul></section>
    <section data-part="missing" hidden><ul class="people">@forelse ($missing as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><a href="{{ route('staff.lms.student', $s) }}" data-pane>{{ $s->name }}</a><small>{{ __('Roll :code', ['code' => $n($s->code)]) }}</small></span></li>@empty<li><span class="muted">{{ __('All have taken it.') }}</span></li>@endforelse</ul></section>
</div>
<footer><a class="btn" href="{{ route('staff.lms.quiz', $quiz) }}"><x-icon name="pen"/>{{ __('Change') }}</a>@if ($attempts->isEmpty())<form method="post" action="{{ route('staff.lms.quiz.delete', $quiz) }}" data-ask="{{ __('Delete the quiz?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the quiz') }}</button></form>@endif</footer>
