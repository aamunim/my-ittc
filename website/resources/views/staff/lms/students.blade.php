@extends('staff.layout')
@section('title', __('LMS: trainees'))
@php use App\Support\Local; @endphp
@section('content')
    <div class="title">
        <h1>{{ __('Trainees') }}</h1>
        <form method="post" action="{{ route('staff.lms.students.fetch') }}">@csrf<button class="btn blue">{{ __('Get from MY ITTC') }}</button></form>
    </div>
    <p class="hint">{{ __('Names, batches and fees come from MY ITTC and cannot be changed here. :not When someone enters the LMS, their details are renewed by themselves.', ['not' => $fetched ? __('Last taken on :fetched, :g.', ['fetched' => Local::date(\Carbon\Carbon::parse($fetched)), 'g' => Local::digits(\Carbon\Carbon::parse($fetched)->format('g:i A'))]) : __('Not taken yet: press the button above.')]) }}</p>
    @if ($count)
        <form class="find lmsfind" role="search">
            <select name="batch" aria-label="{{ __('Batch') }}" data-go>
                <option value="">{{ __('All batches (:count)', ['count' => Local::digits($count)]) }}</option>
                @foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch === $b->id)>{{ $b->label() }}</option>@endforeach
            </select>
            <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search by name or roll') }}" aria-label="{{ __('Search') }}">
            <button class="btn line">{{ __('Search') }}</button>
        </form>
        <div class="box over">
            <table class="tbl">
                <thead><tr><th>{{ __('Name') }}</th><th>{{ __('Last here') }}</th><th class="n">{{ __('Overdue') }}</th><th>LMS</th><th></th></tr></thead>
                <tbody>
                    @forelse ($students as $s)
                        <tr>
                            <td class="faced">@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<b>{{ $s->name }}</b><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}@if ($s->batch), {{ $s->batch->label() }}@endif</small></td>
                            <td data-l="{{ __('Last here') }}">{{ $s->seen_at ? ($s->seen_at->isToday() ? __('Today') : trans_choice(':seenat day ago|:seenat days ago', (int) ceil($s->seen_at->diffInDays(now())), ['seenat' => Local::digits((int) ceil($s->seen_at->diffInDays(now())))])) : __('Not yet') }}</td>
                            <td class="n" data-l="{{ __('Overdue') }}">@if ($s->overdue){{ Local::money($s->overdue) }}<small>{{ trans_choice(':s day late|:s days late', $s->lateDays(), ['s' => Local::digits($s->lateDays())]) }}</small>@else {{ __('None') }} @endif</td>
                            <td data-l="LMS">
                                @if ($s->is_exempt)<em class="tag b">{{ __('Exempted') }}</em>
                                @else {!! ['limit' => __('<em class="tag y">Partly closed</em>'), 'lock' => __('<em class="tag r">Closed</em>'), 'remind' => __('<em class="tag y">Reminding</em>')][$s->feeAct()] ?? __('<em class="tag g">Open</em>') !!}
                                @endif
                            </td>
                            <td class="n">
                                @if ($s->overdue || $s->is_exempt)
                                    <form method="post" action="{{ route('staff.lms.students.exempt', $s) }}">@csrf @method('PUT')<input type="hidden" name="exempt" value="{{ $s->is_exempt ? 0 : 1 }}"><button class="link">{{ $s->is_exempt ? __('End exemption') : __('Exempt') }}</button></form>
                                @endif
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="5">{{ __('No such trainee.') }}</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
        {{ $students->links('parts.pages') }}
    @endif
@endsection
