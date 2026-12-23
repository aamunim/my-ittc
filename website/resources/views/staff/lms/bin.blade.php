{{-- What was deleted in the LMS. --}}
@extends('staff.layout')
@section('title', __('LMS: trash'))
@php use App\Support\{Bin, Local, Trash}; $n = fn ($x) => Local::digits($x); @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Trash') }}</h1><p>{{ trans_choice('What is deleted stays here for :x day, then is removed for good by itself.|What is deleted stays here for :x days, then is removed for good by itself.', Trash::DAYS, ['x' => $n(Trash::DAYS)]) }}</p></div></div>
    @if ($all->isEmpty())<p class="box">{{ __('The trash is empty.') }}</p>@else
        <div class="box over"><table class="tbl bint"><thead><tr><th><input type="checkbox" data-all aria-label="{{ __('Choose all') }}"></th><th>{{ __('Name') }}</th><th>{{ __('Deleted by') }}</th><th>{{ __('Stays') }}</th><th></th></tr></thead>
            <tbody>@foreach ($all as $b)@php [$icon, $what] = Bin::kind($b->kind); @endphp<tr><td><input type="checkbox" form="bulk" name="ids[]" value="{{ $b->id }}" aria-label="{{ __('Choose :name', ['name' => $b->title]) }}"></td><td><span><b>{{ $b->title }}</b><small>{{ collect([$what, $b->place])->filter()->join(', ') }}</small></span></td>
                <td data-l="{{ __('Deleted by') }}"><span>{{ $b->by }}<small>{{ Local::date($b->created_at) }}</small></span></td><td data-l="{{ __('Stays') }}">{{ trans_choice(':n more day|:n more days', Bin::daysLeft($b), ['n' => $n(Bin::daysLeft($b))]) }}</td>
                <td class="n"><form method="post" action="{{ route('staff.lms.bin') }}">@csrf<input type="hidden" name="ids[]" value="{{ $b->id }}"><button class="btn line small" aria-label="{{ __('Bring back :title', ['title' => $b->title]) }}">{{ __('Bring back') }}</button></form></td></tr>@endforeach</tbody></table></div>
        <form id="bulk" class="bulk" method="post" action="{{ route('staff.lms.bin') }}" hidden>@csrf<b></b><button class="btn">{{ __('Bring back') }}</button><button class="btn" name="_method" value="DELETE" data-confirm="{{ __('Delete the selected ones for good? They cannot be brought back.') }}">{{ __('Delete for good') }}</button></form>
        {{ $all->links('parts.pages') }}
    @endif
@endsection
