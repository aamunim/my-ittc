{{-- What the files of the LMS take. --}}
@extends('staff.layout')
@section('title', __('Space the files take'))
@php use App\Support\{Local, Space}; $most = max(1, $used->max('size') ?? 1); @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.materials') }}">{{ __('Course materials') }}</a></p>
    <div class="title"><div><h1>{{ __('Space the files take') }}</h1><p>{{ trans_choice(':count file|:count files', $count, ['count' => Local::digits($count)]) }}, {{ Local::size($total) }}</p></div></div>
    @if (! $count)<p class="box">{{ __('No files yet.') }}</p>@else
        <section class="box lms"><h2>{{ __('What takes the space') }}</h2>@foreach ($used as $u)<div class="hb"><span>{{ $u->name }} <small class="muted">{{ Local::digits($u->count) }}</small></span><span class="meter"><i style="width:{{ max(1, round(100 * $u->size / $most)) }}%"></i></span><b>{{ Local::size($u->size) }}</b></div>@endforeach<p class="muted">{{ __('A subject copied for a new session shares its files with the old one, so the server holds less than this.') }}</p></section>
        @if ($unopened->isNotEmpty())
            <h2>{{ __('Nobody has opened these') }}</h2><p class="muted">{{ __('Materials shown for more than :n days without a trainee opening them', ['n' => Local::digits(Space::NEW)]) }}</p>
            <div class="box over"><table class="tbl"><thead><tr><th><input type="checkbox" data-all aria-label="{{ __('Choose all') }}"></th><th>{{ __('Name') }}</th><th>{{ __('Subject') }}</th><th class="n">{{ __('Size') }}</th></tr></thead>
                <tbody>@foreach ($unopened as $m)<tr><td><input type="checkbox" form="bulk" name="ids[]" value="{{ $m->id }}" aria-label="{{ __('Choose :name', ['name' => $m->t('title')]) }}"></td><td><a href="{{ route('staff.lms.material.show', $m) }}" data-pane>@include('staff.lms.kind', ['kind' => $m->kind])<b>{{ $m->t('title') }}</b></a></td><td data-l="{{ __('Subject') }}">{{ $m->subject->t('name') }}</td><td class="n" data-l="{{ __('Size') }}">{{ $m->about() }}</td></tr>@endforeach</tbody></table></div>
            <form id="bulk" class="bulk" method="post" action="{{ route('staff.lms.materials.bulk') }}" hidden>@csrf<b></b><button class="btn" name="do" value="hide">{{ __('Hide') }}</button><button class="btn" name="do" value="delete" data-confirm="{{ __('Delete the chosen materials? Their files go too.') }}">{{ __('Delete') }}</button></form>
        @endif
        <h2>{{ __('The largest files') }}</h2>
        <div class="box over"><table class="tbl"><thead><tr><th>{{ __('Name') }}</th><th>{{ __('Where it is') }}</th><th>{{ __('Since') }}</th><th class="n">{{ __('Size') }}</th></tr></thead>
            <tbody>@foreach ($largest as $f)<tr><td>@if ($f->page)<a href="{{ $f->page[1] }}" @if ($f->page[2]) data-pane @endif><b>{{ $f->page[0] ?: $f->name }}</b></a>@else<b>{{ $f->name }}</b>@endif<small>{{ $f->name }}.{{ $f->ext }}</small></td><td data-l="{{ __('Where it is') }}">{{ $f->place }}</td><td data-l="{{ __('Since') }}">{{ Local::date($f->created_at) }}</td><td class="n" data-l="{{ __('Size') }}">{{ Local::size($f->size) }}</td></tr>@endforeach</tbody></table></div>
    @endif
@endsection
