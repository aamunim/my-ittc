@extends('staff.layout')
@section('title', __('LMS: attendance'))
@php
    use App\Models\Learn\{ClassTime, RollCall}; use App\Support\{Learn, Local}; use Carbon\CarbonImmutable;
    $n = fn ($x) => Local::digits($x); $here = fn (array $with = []) => route('staff.lms.attendance', array_filter($with + $of));
    $go = fn ($m) => $here(['month' => $m, 'from' => null, 'to' => null]); $name = fn ($m) => trim(preg_replace('/^\S+ /u', '', Local::date($m)));
    $marks = ['p' => ['', __('Here')], 'l' => [__('L'), __('Late')], 'a' => [__('A'), __('Absent')], 's' => ['½', __('Missed some')], 'v' => [__('Lv'), __('On leave')]];
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Attendance') }}</h1><p>{{ __('Teachers call the roll from the routine of the LMS. Coming late counts as being there.') }}</p></div><div class="row"><a class="btn line" href="{{ route('staff.lms.register', array_filter(['batch' => $of['batch'], 'subject' => $of['subject'], 'month' => $month?->format('Y-m')])) }}"><x-icon name="page"/>{{ __('Print the register') }}</a>@if ($students->isNotEmpty())<a class="btn line" href="{{ $here(['excel' => 1]) }}"><x-icon name="down"/>{{ __('Get Excel') }}</a>@endif<a class="btn" href="{{ route('staff.lms.leave') }}" data-pane><x-icon name="plus"/>{{ __('Give leave') }}</a></div></div>
    <div class="tools">
        <nav class="hop" aria-label="{{ __('Month') }}">@if ($month)<a class="ib" href="{{ $go($month->subMonth()->format('Y-m')) }}" aria-label="{{ __('Previous month') }}"><x-icon name="back"/></a><b>{{ $name($month) }}</b>@if ($month->lt(today()->startOfMonth()))<a class="ib fwd" href="{{ $go($month->addMonth()->format('Y-m')) }}" aria-label="{{ __('Next month') }}"><x-icon name="back"/></a>@endif <a href="{{ $go('all') }}">{{ __('All months') }}</a>
            @else<b>{{ $of['from'] || $of['to'] ? collect([$of['from'], $of['to']])->map(fn ($d) => $d ? Local::shortDate(CarbonImmutable::parse($d)) : '…')->join(' – ') : __('All months') }}</b> <a href="{{ $go(null) }}">{{ __('Month by month') }}</a>@endif</nav>
        <form class="find slim"><input type="hidden" name="month" value="{{ $of['month'] }}">
            <select name="batch" aria-label="{{ __('Batch') }}" data-go><option value="">{{ __('All batches') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) $of['batch'] === $b->id)>{{ $b->label() }}</option>@endforeach</select>
            <select name="subject" aria-label="{{ __('Subject') }}" data-go><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) $of['subject'] === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
            <details class="colmenu" @if ($of['from'] || $of['to']) data-on @endif><summary class="btn line"><x-icon name="calendar"/>{{ __('Other dates') }}</summary><div class="box"><label class="fld"><span>{{ __('From') }}</span><input type="date" name="from" value="{{ $of['from'] }}"></label><label class="fld"><span>{{ __('Until') }}</span><input type="date" name="to" value="{{ $of['to'] }}"></label><button class="btn">{{ __('Show') }}</button></div></details>
        </form>
    </div>
    @if ($students->isEmpty())<p>{{ __('No roll call yet.') }}</p>@else
        <section class="box lms">
            <div class="cap"><h2>{{ __('Every trainee, every class day') }}</h2><p class="heat legend">@foreach ($marks as $k => [$sign, $word])<span><i class="k{{ $k }}">{{ $sign }}</i>{{ $word }}</span>@endforeach</p></div>
            <div class="over"><table class="heat"><thead><tr><th scope="col">{{ __('Trainee') }}</th>@foreach ($days as $d)@php $d = CarbonImmutable::parse($d); @endphp<th scope="col">{{ mb_substr(Learn::day($d), 0, Local::bangla() ? 3 : 2) }}<br>{{ $n($d->day) }}</th>@endforeach<th scope="col">{{ __('Rate') }}</th></tr></thead>
                <tbody>@foreach ($students as $s)@php $x = $sums[$s->id]; @endphp<tr><th scope="row"><a href="{{ route('staff.lms.student', $s) }}" data-pane>{{ $s->name }}</a><small>{{ $n($s->code) }}</small></th>
                    @foreach ($days as $d)@php $c = $cells[$s->id][$d] ?? null; @endphp<td>@if ($c)<i class="k{{ $c[0] }}" role="img" aria-label="{{ $c[1] }}" title="{{ Local::shortDate(CarbonImmutable::parse($d)) }}: {{ $c[1] }}">{{ $marks[$c[0]][0] }}</i>@endif</td>@endforeach
                    <td class="rate"><b @class(['late' => $x->percent < RollCall::LOW])>{{ $n($x->percent) }}%</b><small title="{{ __('Here') }} {{ $n($x->here) }}, {{ __('Late') }} {{ $n($x->late) }}, {{ __('Absent') }} {{ $n($x->absent) }}@if ($x->leave), {{ __('On leave') }} {{ $n($x->leave) }}@endif">{{ __(':n of :all', ['n' => $n($x->here + $x->late), 'all' => $n($x->all)]) }}</small></td></tr>@endforeach</tbody></table></div>
            @if ($days->count() === 31)<p class="muted">{{ __('The last 31 class days are drawn. The rate counts them all.') }}</p>@endif
        </section>{{ $students->links('parts.pages') }}
        <div class="two">
            <section class="box lms"><h2>{{ __('By subject') }}</h2>@foreach ($subjects->only($bySubject->keys()->all()) as $s)<div class="hb {{ $s->colour() }}"><span>{{ $s->t('name') }}</span><span class="meter"><i style="width:{{ $bySubject[$s->id]->percent }}%"></i></span><b>{{ $n($bySubject[$s->id]->percent) }}%</b></div>@endforeach</section>
            <section class="box lms"><h2>{{ __('Under :low%', ['low' => $n(RollCall::LOW)]) }} @if ($low->isNotEmpty())<small class="muted">{{ $n($low->count()) }}</small>@endif</h2>
                @if ($low->isEmpty())<p class="muted">{{ __('Nobody now.') }}</p>@else<ul class="people">@foreach ($lowest as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><a href="{{ route('staff.lms.student', $s) }}" data-pane><b>{{ $s->name }}</b></a><small>{{ collect([$n($s->code), $s->batch?->label()])->filter()->join(', ') }}</small></span><em class="tag r">{{ $n($low[$s->id]->percent) }}%</em></li>@endforeach</ul>@endif</section>
        </div>
    @endif
    @if ($leaves->isNotEmpty())<section class="box lms after"><h2>{{ __('Approved leave') }} <small class="muted">{{ $n($leaves->count()) }}</small></h2><ul class="rows">@foreach ($leaves as $l)<li>@include('staff.lms.face', ['name' => $l->student->name, 'id' => $l->student_id])<span><a href="{{ route('staff.lms.leave', $l) }}" data-pane><b>{{ $l->student->name }}</b></a><small>{{ collect([$l->student->batch?->label(), $l->why, $l->who])->filter()->join(', ') }}</small></span><em class="tag b">{{ $l->days() }}</em></li>@endforeach</ul></section>@endif
    @if ($last->isNotEmpty())<section class="box lms after"><h2>{{ __('Latest roll calls') }}</h2><ul class="rows">@foreach ($last as $c)<li>@include('staff.lms.face', ['colourOf' => $c->subject])<span><a href="{{ route('staff.lms.call', $c) }}" data-pane><b>{{ $c->subject->t('name') }}</b></a><small>{{ Local::date($c->day) }}, {{ ClassTime::time($c->starts_at) }}, {{ $c->who }}</small></span><em class="tag">{{ __(':absentcount of :s', ['absentcount' => $n($c->students_count - $c->absent_count), 's' => $n($c->students_count)]) }}</em></li>@endforeach</ul></section>@endif
@endsection
