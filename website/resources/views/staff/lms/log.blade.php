{{-- Who changed what in the LMS. --}}
@extends('staff.layout')
@section('title', __('LMS: who changed what'))
@php use App\Support\Local; $names = ['added' => __('Added'), 'changed' => __('Changed'), 'deleted' => __('Deleted')]; $tones = ['added' => 'g', 'deleted' => 'r', 'deleted for good' => 'r', 'brought back from trash' => 'b']; @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Who changed what') }}</h1><p>{{ __('The work of staff in the LMS, the latest first') }}</p></div></div>
    <form class="find logfind" role="search"><select name="who" aria-label="{{ __('Who') }}" data-go><option value="">{{ __('Everyone') }}</option>@foreach ($people as $p)<option @selected(($of['who'] ?? '') === $p)>{{ $p }}</option>@endforeach</select><select name="did" aria-label="{{ __('What was done') }}" data-go><option value="">{{ __('All that was done') }}</option>@foreach ($actions as $a)<option value="{{ $a }}" @selected(($of['did'] ?? '') === $a)>{{ $names[$a] }}</option>@endforeach</select><input type="date" name="day" value="{{ $of['day'] ?? '' }}" aria-label="{{ __('Day') }}"><input type="search" name="q" value="{{ $of['q'] ?? '' }}" placeholder="{{ __('Name or subject') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
    @if ($rows->isEmpty())<p class="box">{{ array_filter($of) ? __('Nothing found.') : __('Nothing has been changed yet.') }}</p>@else
        @foreach ($rows->groupBy(fn ($r) => $r->created_at->toDateString()) as $some)<section class="box lms days"><h2>{{ Local::date($some[0]->created_at) }}</h2><ul class="plain">@foreach ($some as $r)<li><time>{{ Local::digits($r->created_at->format('g:i')) }} {{ $r->created_at->format('A') }}</time><span class="grow"><b>{{ $r->subject }}</b><small>{{ $r->staff_name }}</small></span><em class="tag {{ $tones[$r->action] ?? '' }}">{{ $names[$r->action] ?? __($r->action) }}</em></li>@endforeach</ul></section>@endforeach
        {{ $rows->links('parts.pages') }}
    @endif
@endsection
