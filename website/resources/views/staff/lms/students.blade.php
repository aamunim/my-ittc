@extends('staff.layout')
@section('title', __('LMS: trainees'))
@php
    use App\Models\Learn\RollCall; use App\Support\{AtRisk, Local, Roster};
    $query = ['show' => $show === 'all' ? null : $show, 'batch' => $batch, 'q' => $words, 'sort' => $sort === 'code' ? null : $sort, 'down' => $down ?: null];
    $here = fn (array $with = []) => route('staff.lms.students', array_filter($with + $query));
    $chips = ['all' => __('All'), 'call' => __('Worth a call'), 'again' => __('Call again today'), 'fee' => __('Fees overdue'), 'today' => __('Here today')];
    $columns = ['seen' => __('Last here'), 'share' => __('Finished'), 'attends' => __('Attendance'), 'overdue' => __('Overdue')];
    $numbers = ['attends', 'overdue'];
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Trainees') }}</h1><p>{{ trans_choice(':n trainee.|:n trainees.', $count, ['n' => Local::digits($count)]) }} {{ __('Names, batches and fees come from MY ITTC.') }} {{ $fetched ? __('Last taken on :fetched, :g.', ['fetched' => Local::date(\Carbon\Carbon::parse($fetched)), 'g' => Local::digits(\Carbon\Carbon::parse($fetched)->format('g:i A'))]) : __('Not taken yet: press the button.') }}</p></div>
        <form method="post" action="{{ route('staff.lms.students.fetch') }}">@csrf<button class="btn {{ $count ? 'line' : '' }}"><x-icon name="down"/>{{ __('Get from MY ITTC') }}</button></form></div>
    @if ($count)
        <nav class="chips" aria-label="{{ __('Which trainees') }}">@foreach ($chips as $key => $label)<a href="{{ $here(['show' => $key === 'all' ? null : $key]) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }} <small>{{ Local::digits($counts[$key]) }}</small></a>@endforeach</nav>
        <div class="tools">
            <form class="find" role="search">@foreach (['show', 'sort', 'down'] as $keep)@if ($query[$keep])<input type="hidden" name="{{ $keep }}" value="{{ $query[$keep] }}">@endif @endforeach
                @if ($batches->count() > 1)<select name="batch" aria-label="{{ __('Batch') }}" data-go><option value="">{{ __('All batches') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch === $b->id)>{{ $b->label() }}</option>@endforeach</select>@elseif ($batch)<input type="hidden" name="batch" value="{{ $batch }}">@endif
                <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Name or roll') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
            <div class="row"><details class="colmenu" data-cols="trainees"><summary class="btn line"><x-icon name="tune"/>{{ __('Columns') }}</summary><div>@foreach ($columns + ['lms' => 'LMS'] as $key => $label)<label><input type="checkbox" value="{{ $key }}" checked>{{ $label }}</label>@endforeach</div></details>
                <a class="btn line" href="{{ $here(['excel' => 1]) }}"><x-icon name="down"/>Excel</a></div>
        </div>
        @if ($show === 'call')<p class="muted">{{ __('The last 60 days: 14 days away from the LMS, two or more assignments not handed in, or attendance under 75%.') }}</p>@endif
        @if ($show === 'again')<p class="muted">{{ __('Those whose day for the next call has come. Writing down a new call takes them off this list.') }}</p>@endif
        @if ($students->isEmpty())<p>{{ __('Nobody here.') }}</p>@else
            <div class="box over"><table class="tbl ppl" data-table="trainees">
                <thead><tr><th><input type="checkbox" data-all aria-label="{{ __('Choose all') }}"></th>
                    @foreach (['name' => __('Name')] + $columns as $key => $label)
                        @php $turn = $sort === $key ? ! $down : $key === 'overdue'; @endphp
                        <th @class(['n' => in_array($key, $numbers), "co-$key"]) @if ($sort === $key) aria-sort="{{ $down ? 'descending' : 'ascending' }}" @endif><a href="{{ $here(['sort' => $key, 'down' => $turn ?: null]) }}">{{ $label }}@if ($sort === $key)<span aria-hidden="true"> {{ $down ? '↓' : '↑' }}</span>@endif</a></th>
                    @endforeach
                    <th class="co-lms">LMS</th></tr></thead>
                <tbody>@foreach ($students as $s)
                    @php $away = $s->seen_at && $s->seen_at->diffInDays(now()) >= AtRisk::AWAY; [$word, $colour] = $s->feeTag(); @endphp
                    <tr>
                        <td><input type="checkbox" form="bulk" name="ids[]" value="{{ $s->id }}" aria-label="{{ __('Choose :name', ['name' => $s->name]) }}"></td>
                        <td><a class="pers" href="{{ route('staff.lms.student', $s) }}" data-pane>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><b>{{ $s->name }}</b><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}@if ($s->batch), {{ $s->batch->label() }}@endif</small>@if (in_array($show, ['call', 'again']))@foreach ($s->why as $why)<em class="tag {{ count($s->why) > 1 ? 'r' : 'y' }}">{{ $why }}</em> @endforeach @endif @if ($s->leave)<em class="tag b">{{ __('On leave until :day', ['day' => Local::shortDate($s->leave->to_day)]) }}</em>@endif</span></a>
                            @if (in_array($show, ['call', 'again']))<div class="lastcall">@if ($s->call)<b>{{ $s->call->said() }}</b>@if ($s->call->body)<span>{{ Str::limit($s->call->body, 140) }}</span>@endif @if ($s->call->again_on)<em class="tag {{ $s->call->isDue() ? 'r' : 'y' }}">{{ __('Call again on :day', ['day' => Local::shortDate($s->call->again_on)]) }}</em>@endif @else<span>{{ __('Not called yet') }}</span>@endif<a href="{{ route('staff.lms.student', [$s, 'tab' => 'care']) }}" data-pane>{{ __('Write down a call') }}</a></div>@endif</td>
                        <td class="co-seen" data-l="{{ __('Last here') }}">@if ($away)<span class="tag r">{{ Roster::ago($s->seen_at) }}</span>@else{{ Roster::ago($s->seen_at) }}@endif</td>
                        <td class="co-share" data-l="{{ __('Finished') }}">@if ($s->share === null)–@else<span class="load"><i><u style="width:{{ $s->share }}%"></u></i><b>{{ Local::digits($s->share) }}%</b></span>@endif</td>
                        <td class="n co-attends" data-l="{{ __('Attendance') }}">@if ($s->attends === null)–@elseif ($s->attends < RollCall::LOW)<span class="tag r">{{ Local::digits($s->attends) }}%</span>@else{{ Local::digits($s->attends) }}%@endif</td>
                        <td class="n co-overdue" data-l="{{ __('Overdue') }}">@if ($s->overdue){{ Local::money($s->overdue) }}<small>{{ trans_choice(':s day late|:s days late', $s->lateDays(), ['s' => Local::digits($s->lateDays())]) }}</small>@else{{ __('None') }}@endif</td>
                        <td class="co-lms" data-l="LMS"><em id="fee{{ $s->id }}" data-fresh class="tag {{ $colour }}">{{ $word }}</em></td>
                    </tr>
                @endforeach</tbody>
            </table></div>
            {{ $students->links('parts.pages') }}
            <form id="bulk" class="bulk" method="post" action="{{ route('staff.lms.students.bulk') }}" hidden>@csrf<b></b><button class="btn" name="do" value="exempt">{{ __('Exempt from the fee rule') }}</button><button class="btn" name="do" value="end">{{ __('End exemption') }}</button><button class="btn" name="do" value="excel">Excel</button></form>
        @endif
    @endif
    <p style="margin-top:24px"><a href="{{ route('staff.lms.students.gone') }}">{{ __('Delete those who are not in MY ITTC any more') }}</a></p>
@endsection
