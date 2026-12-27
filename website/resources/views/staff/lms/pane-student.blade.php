{{-- A trainee beside the page. --}}
@php
    use App\Models\Learn\{RollCall, Taught}; use App\Support\{Gradebook, Local, Roster};
    $names = Gradebook::names(); $seen = $taught->whereNotNull('observed_at'); $goal = Taught::goal();
    $tab = in_array(request('tab'), ['care', 'work', 'marks', 'teach']) ? request('tab') : 'how';
@endphp
<header>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<div><h2>{{ $s->name }}</h2><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}@if ($s->batch), {{ $s->batch->label() }}@endif</small> <small>{{ __('Last here: :when', ['when' => Roster::ago($s->seen_at)]) }}</small></div></header>
<div class="in" data-tabs>
    <div class="ptabs" role="tablist">@foreach (['how' => __('Overview'), 'care' => __('Calls and leave'), 'work' => __('Work'), 'marks' => __('Marks'), 'teach' => __('Teaching')] as $key => $label)<button type="button" role="tab" data-tab="{{ $key }}" aria-selected="{{ $key === $tab ? 'true' : 'false' }}">{{ $label }}</button>@endforeach</div>
    <section data-part="how" @if ($tab !== 'how') hidden @endif>
        @unless ($s->is_active)<p class="note">{{ __('No longer an active trainee in MY ITTC.') }}</p>@endunless
        @if ($s->is_active && $s->is_finished)<p class="note">{{ __('Completed the course. The LMS stays open, but no class or work waits for them.') }}</p>@endif
        <div class="rings">@include('staff.lms.ring', ['of' => $s->share, 'low' => false, 'name' => __('Finished')])@include('staff.lms.ring', ['of' => $s->attends, 'low' => $s->attends < RollCall::LOW, 'name' => __('Attendance')])@include('staff.lms.ring', ['of' => $handed, 'low' => $handed < 50, 'name' => __('Handed in')])</div>
        @if ($s->leave)<p class="whys"><em class="tag b">{{ __('On leave until :day', ['day' => Local::shortDate($s->leave->to_day)]) }}</em></p>@endif
        @if ($s->why)<p class="whys">@foreach ($s->why as $why)<em class="tag r">{{ $why }}</em> @endforeach</p>@endif
        @if ($s->overdue || $s->is_exempt)
            <div class="owes"><p><b>{{ $s->overdue ? __(':sum overdue', ['sum' => Local::money($s->overdue)]) : __('Nothing overdue') }}</b>@if ($s->overdue)<small>{{ trans_choice(':s day late|:s days late', $s->lateDays(), ['s' => Local::digits($s->lateDays())]) }}</small>@endif</p>
                <form method="post" action="{{ route('staff.lms.students.exempt', $s) }}" data-auto>@csrf @method('PUT')<label class="onoff"><span class="switch"><input type="checkbox" name="exempt" value="1" @checked($s->is_exempt)></span><span><b>{{ __('Exempt from the fee rule') }}</b><small>{{ __('The LMS stays open whatever is due.') }}</small></span></label></form><p class="saved" data-said role="status"></p></div>
        @endif
        <h3>{{ __('Subjects') }}</h3>
        @forelse ($subjects as $x)<div class="hb {{ $x->colour() }}"><span>{{ $x->t('name') }}</span><span class="meter"><i style="width:{{ $progress[$x->id]->share }}%"></i></span><b>{{ Local::digits($progress[$x->id]->share) }}%</b></div>@empty<p class="muted">{{ __('No subject is open to this batch yet.') }}</p>@endforelse
    </section>
    <section data-part="care" @if ($tab !== 'care') hidden @endif>@include('staff.lms.care')</section>
    <section data-part="work" @if ($tab !== 'work') hidden @endif>
        @if ($tasks->isEmpty() && $quizzes->isEmpty())<p class="muted">{{ __('Nothing given yet.') }}</p>@endif
        @if ($tasks->isNotEmpty())<h3>{{ __('Assignments') }}</h3><ul class="rows">@foreach ($tasks as $task)
            @php $paper = $task->mine(); [$word, $colour] = $paper?->state === 'done' ? [$paper->outOf(), 'g'] : ($paper?->mark() ?? [$task->lateBy() ? __('Not submitted') : $task->left(), $task->lateBy() ? 'r' : '']); @endphp
            <li><span><b>{{ $task->t('title') }}</b><small>{{ $task->subject->t('name') }}@if ($paper), {{ $paper->sentAt() }}@endif</small></span><em class="tag {{ $colour }}">{{ $word }}</em></li>@endforeach</ul>@endif
        @if ($quizzes->isNotEmpty())<h3>{{ __('Quizzes') }}</h3><ul class="rows">@foreach ($quizzes as $quiz)
            @php $try = $quiz->mine(); [$word, $colour] = match (true) { (bool) $try?->done_at => [$try->outOf(), 'g'], (bool) $try => [__('Doing it now'), 'b'], $quiz->isOpen() => [__('Not taken yet'), ''], default => [__('Not taken'), 'r'] }; @endphp
            <li><span><b>{{ $quiz->t('title') }}</b><small>{{ $quiz->subject->t('name') }}</small></span><em class="tag {{ $colour }}">{{ $word }}</em></li>@endforeach</ul>@endif
    </section>
    <section data-part="marks" @if ($tab !== 'marks') hidden @endif>
        <p class="muted">{{ __('In-course marks out of 100, as they stand now.') }}</p>
        <ul class="rows">@foreach ($subjects as $x)@php $row = $marks[$x->id]; $split = Gradebook::split($x); @endphp
            <li><span><b>{{ $x->t('name') }}</b><small>{{ collect($split)->map(fn ($most, $part) => $names[$part].' '.Gradebook::show($row->parts[$part]).'/'.Local::digits($most))->join(', ') }}</small></span><strong>{{ Gradebook::show($row->total) }}</strong><em class="tag {{ $row->grade?->published ? 'g' : '' }}">{{ $row->grade?->published ? __('Published') : __('Not published') }}</em></li>@endforeach</ul>
        <a href="{{ route('staff.lms.grades', array_filter(['batch' => $s->batch_id])) }}">{{ __('Marks and results') }}</a>@if ($s->batch_id), <a href="{{ route('staff.lms.result', ['batch' => $s->batch_id, 'student' => $s->id]) }}">{{ __('Result sheet') }}</a>@endif
    </section>
    <section data-part="teach" @if ($tab !== 'teach') hidden @endif>
        <dl><dt>{{ __('School') }}</dt><dd>{{ $s->school?->t('name') ?? __('Not chosen yet') }}</dd><dt>{{ __('Classes taught') }}</dt><dd>{{ __(':n of :all', ['n' => Local::digits($taught->count()), 'all' => Local::digits($goal)]) }}</dd><dt>{{ __('Observed') }}</dt><dd>{{ Local::digits($seen->count()) }}</dd>@if ($seen->whereNotNull('score')->isNotEmpty())<dt>{{ __('Average of the observations') }}</dt><dd>{{ Local::digits(round($seen->whereNotNull('score')->avg('score'), 1)) }} / {{ Local::digits(Taught::most()) }}</dd>@endif</dl>
        <ul class="rows">@foreach ($taught->take(12) as $x)<li><span><b>{{ $x->topic }}</b><small>{{ Local::date($x->day) }}</small></span>@if ($x->observed_at)<em class="tag g">{{ $x->score === null ? __('Observed') : $x->outOf() }}</em>@endif</li>@endforeach</ul>
    </section>
</div>
<footer><a class="btn line" href="{{ config('site.panel_url') }}/students/{{ $s->ittc_id }}" target="_blank" rel="noopener"><x-icon name="phone"/>{{ __('Phone and fees in MY ITTC') }}</a><a class="btn line" href="{{ route('staff.lms.portfolio', $s) }}"><x-icon name="file"/>{{ __('Portfolio') }}</a></footer>
