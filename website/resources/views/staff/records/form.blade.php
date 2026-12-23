@extends('staff.layout')
@section('title', $spec['one'])
@php $sees = isset($fields['body']) || $kind === 'slide'; $live = in_array($kind, ['slide', 'block']); @endphp
@if (isset($fields['body']))
    @push('head')
        <link rel="stylesheet" href="{{ asset('vendor/trix/trix.css') }}">
        <script src="{{ asset('js/editor.js') }}?v={{ filemtime(public_path('js/editor.js')) }}" defer></script>
        <script src="{{ asset('vendor/trix/trix.js') }}" defer></script>
    @endpush
@endif
@section('content')
    <p class="crumb"><a href="{{ $kind === 'block' ? route('staff.home') : route('staff.records.index', $kind) }}">{{ $kind === 'block' ? __('Home page') : $spec['label'] }}</a></p>
    <h1>{{ $record->exists ? $record->t($spec['title']) : __('New: :one', ['one' => $spec['one']]) }}</h1>
    @include('staff.draft')
    <form method="post" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}"
        action="{{ $record->exists ? route('staff.records.update', [$kind, $record->id]) : route('staff.records.store', $kind) }}">
        @csrf
        @if ($record->exists) @method('PUT') @endif
        @include('staff.languages')
        @foreach ($fields as $name => [$label, $type])
            @continue(isset($fields[Str::chopEnd($name, '_en')]) && str_ends_with($name, '_en'))
            <div @isset($spec['when'][$name]) data-for="{{ $spec['when'][$name] }}" @endisset>
            @isset($spec['heads'][$name])<h2 class="chapter">{{ $spec['heads'][$name] }}</h2>@endisset
            @if (isset($fields["{$name}_en"]))
                <div @class(['pair', 'tall' => $type === 'rich'])>
                    @foreach (["{$name}_en" => __('English'), $name => __('Bangla')] as $name => $language)
                        @include('staff.field', ['value' => $type === 'rich' ? App\Support\Html::show($record->$name) : $record->$name])
                    @endforeach
                </div>
                </div>
                @continue
            @endif
            @include('staff.field', ['language' => null, 'value' => match (true) {
                $name === 'published_on' && ! $record->exists => preg_match('/^\d{4}-\d\d-\d\d$/', (string) request()->query('date')) ? request()->query('date') : today(),
                $name === 'rating' && ! $record->exists => 5,
                default => $record->$name,
            }])
            </div>
        @endforeach
        <div class="save"><button class="btn">{{ __('Save') }}</button> <a href="{{ $kind === 'block' ? route('staff.home') : route('staff.records.index', $kind) }}">{{ __('Go back') }}</a>
            @if ($sees)@include('staff.preview-buttons', ['to' => route('staff.records.preview', array_filter([$kind, 'id' => $record->id]))])@endif
            <span class="saved" data-saved></span></div>
        @if ($sees && array_intersect(['image', 'file'], array_keys($fields)))<p class="hint">{{ __('New pictures or PDFs from this phone or computer are seen only after saving. Those chosen from the library also show in the preview.') }}</p>@endif
    </form>

    @if ($live)@include('staff.live', ['to' => route('staff.records.preview', array_filter([$kind, 'id' => $record->id])), 'part' => $kind === 'block' ? 'block-'.($record->id ?? 'new') : ''])@endif
    @include('staff.versions', ['to' => fn ($v) => route('staff.records.restore', [$kind, $record->id, $v])])

    @if ($kind === 'album' && $record->exists)
        <section class="photos">
            <h2>{{ __('Photo') }}</h2>
            <label class="btn line upload">{{ __('Choose pictures') }}
                <input type="file" multiple accept="image/jpeg,image/png,image/webp" data-photos="{{ route('staff.photos.store', $record) }}">
            </label>
            <button type="button" class="btn line" data-library="image" data-album="{{ route('staff.photos.store', $record) }}">{{ __('Choose from the library') }}</button>
            <p class="hint" data-progress role="status">{{ __('You can choose many at once.') }}</p>
            <ul>
                @foreach ($record->photos as $photo)
                    <li>
                        <img src="{{ App\Support\Media::url($photo->path) }}" alt="" loading="lazy">
                        <form method="post" action="{{ route('staff.photos.update', $photo) }}">
                            @csrf @method('PUT')
                            <input name="caption_en" value="{{ $photo->caption_en }}" placeholder="{{ __('Caption, English') }}" aria-label="{{ __('Caption, English') }}" maxlength="200">
                            <input name="caption" value="{{ $photo->caption }}" placeholder="{{ __('Caption, Bangla') }}" aria-label="{{ __('Caption, Bangla') }}" maxlength="200">
                            <label class="check"><input type="checkbox" name="is_pinned" value="1" @checked($photo->is_pinned)> {{ __('First on the home page') }}</label>
                            <button class="link">{{ __('Save') }}</button>
                        </form>
                        <button type="button" class="link" data-turn="{{ route('staff.photos.replace', $photo) }}" data-src="{{ App\Support\Media::url($photo->path) }}">{{ __('Crop or rotate') }}</button>
                        <form method="post" action="{{ route('staff.photos.delete', $photo) }}">@csrf @method('DELETE')<button class="link danger">{{ __('Move to trash') }}</button></form>
                    </li>
                @endforeach
            </ul>
        </section>
    @endif

    @if ($record->exists && ! $record->is_system)
        <form class="delete" method="post" action="{{ route('staff.records.delete', [$kind, $record->id]) }}">
            @csrf @method('DELETE')
            <button class="link danger">{{ __('Move this to trash (:one)', ['one' => $spec['one']]) }}</button>
            <p class="hint">{{ __('It leaves the site:album. It can be brought back from the trash for 30 days.', ['album' => $kind === 'album' ? __(', with all its photos') : '']) }}</p>
        </form>
    @endif
@endsection
