@extends('staff.layout')
@section('title', __('File library'))
@php use App\Support\{Local, Media}; @endphp
@section('content')
    <div class="title">
        <h1>{{ __('File library') }}</h1>
        <label class="btn upload"><x-icon name="plus"/>{{ __('Upload pictures or PDFs') }}
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" data-photos="{{ route('staff.upload') }}">
        </label>
    </div>
    <p class="lead" data-progress role="status">{{ trans_choice(':count file, :size. Not used: :unused.|:count files, :size. Not used: :unused.', $count, ['count' => Local::digits($count), 'size' => Local::size($size), 'unused' => Local::size($unused)]) }}</p>
    <div class="bar">
        <nav class="tabs" aria-label="{{ __('Which to show') }}">
            @foreach ($shows as $key => $label)<a href="{{ route('staff.files', array_filter(['show' => $key])) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }}</a>@endforeach
        </nav>
        <form class="find" action="{{ route('staff.files') }}" role="search">
            @if ($show)<input type="hidden" name="show" value="{{ $show }}">@endif
            <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('File name, or where it is used') }}" aria-label="{{ __('Search') }}" maxlength="80">
        </form>
    </div>
    @if ($files->isEmpty())
        <p>{{ $words !== '' || $show !== '' ? __('No such file.') : __('No files uploaded yet.') }}</p>
    @else
        <form id="bulk" method="post" action="{{ route('staff.files') }}">@csrf @method('DELETE')</form>
        @if ($show === 'unused')<label class="check all"><input type="checkbox" data-all autocomplete="off"> {{ __('Select all on this page') }}</label>@endif
        <ul class="files">
            @foreach ($files as $f)
                @php $name = $f['name'] ?? ($f['type'] === 'pdf' ? __('Unnamed PDF') : __('Unnamed picture')); @endphp
                <li class="box">
                    <a class="face" href="{{ Media::url($f['path']) }}" target="_blank" rel="noopener">@if ($f['type'] === 'image')<img src="{{ Media::url($f['path']) }}" alt="" loading="lazy">@else<span>PDF</span>@endif<span class="sr">{{ __('Open :name', ['name' => $name]) }}</span></a>
                    <div>
                        <b title="{{ $name }}">{{ $name }}</b>
                        <small>{{ Local::size($f['size']) }}, {{ Local::date(Carbon\Carbon::createFromTimestamp($f['time'], config('app.timezone'))) }}</small>
                        @forelse (array_slice($f['uses'], 0, 3) as [$what, $url])
                            <a class="use" href="{{ $url }}">{{ $what }}</a>
                        @empty
                            <label class="check"><input type="checkbox" form="bulk" name="paths[]" value="{{ $f['path'] }}" aria-label="{{ __('Select :name to delete', ['name' => $name]) }}" autocomplete="off"> {{ __('Not used anywhere') }}</label>
                        @endforelse
                        @if (count($f['uses']) > 3)<small>{{ trans_choice('in :uses more place|in :uses more places', count($f['uses']) - 3, ['uses' => Local::digits(count($f['uses']) - 3)]) }}</small>@endif
                    </div>
                </li>
            @endforeach
        </ul>
        <div class="bulk" hidden>
            <b></b>
            <button class="btn small" form="bulk" data-confirm="{{ __('Delete the selected files for good? They do not go to the trash and cannot be brought back.') }}">{{ __('Delete for good') }}</button>
        </div>
        {{ $files->links('parts.pages') }}
    @endif
@endsection
