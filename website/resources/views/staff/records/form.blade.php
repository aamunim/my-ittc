@extends('staff.layout')
@section('title', $spec['one'])
@if (isset($fields['body']))
    @push('head')
        <link rel="stylesheet" href="{{ asset('vendor/trix/trix.css') }}">
        <script src="{{ asset('js/editor.js') }}?v={{ filemtime(public_path('js/editor.js')) }}" defer></script>
        <script src="{{ asset('vendor/trix/trix.js') }}" defer></script>
    @endpush
@endif
@section('content')
    <p class="crumb"><a href="{{ route('staff.records.index', $kind) }}">{{ $spec['label'] }}</a></p>
    <h1>{{ $record->exists ? $record->t($spec['title']) : 'নতুন '.$spec['one'] }}</h1>
    @include('staff.draft')
    <form method="post" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}"
        action="{{ $record->exists ? route('staff.records.update', [$kind, $record->id]) : route('staff.records.store', $kind) }}">
        @csrf
        @if ($record->exists) @method('PUT') @endif
        @include('staff.languages')
        @foreach ($fields as $name => [$label, $type])
            @continue(isset($fields[Str::chopEnd($name, '_en')]) && str_ends_with($name, '_en'))
            @if (isset($fields["{$name}_en"]))
                <div @class(['pair', 'tall' => $type === 'rich'])>
                    @foreach (["{$name}_en" => 'ইংরেজি', $name => 'বাংলা'] as $name => $language)
                        @include('staff.field', ['value' => $type === 'rich' ? App\Support\Html::show($record->$name) : $record->$name])
                    @endforeach
                </div>
                @continue
            @endif
            @include('staff.field', ['language' => null, 'value' => match (true) {
                $name === 'published_on' && ! $record->exists => preg_match('/^\d{4}-\d\d-\d\d$/', (string) request()->query('date')) ? request()->query('date') : today(),
                $name === 'rating' && ! $record->exists => 5,
                default => $record->$name,
            }])
        @endforeach
        <div class="save"><button class="btn">সেভ করুন</button> <a href="{{ route('staff.records.index', $kind) }}">ফিরে যান</a>
            @if (isset($fields['body']))@include('staff.preview-buttons', ['to' => route('staff.records.preview', array_filter([$kind, 'id' => $record->id]))])@endif
            <span class="saved" data-saved></span></div>
        @if (isset($fields['body']) && array_intersect(['image', 'file'], array_keys($fields)))<p class="hint">ফোন বা কম্পিউটার থেকে নতুন তোলা ছবি বা PDF সেভ করার পরেই দেখা যায়। লাইব্রেরি থেকে বাছলে আগে দেখে নেওয়ার পাতাতেও আসে।</p>@endif
    </form>

    @include('staff.versions', ['to' => fn ($v) => route('staff.records.restore', [$kind, $record->id, $v])])

    @if ($kind === 'album' && $record->exists)
        <section class="photos">
            <h2>ছবি</h2>
            <label class="btn line upload">ছবি বেছে নিন
                <input type="file" multiple accept="image/jpeg,image/png,image/webp" data-photos="{{ route('staff.photos.store', $record) }}">
            </label>
            <button type="button" class="btn line" data-library="image" data-album="{{ route('staff.photos.store', $record) }}">লাইব্রেরি থেকে বাছুন</button>
            <p class="hint" data-progress role="status">একসাথে অনেকগুলো বাছা যায়।</p>
            <ul>
                @foreach ($record->photos as $photo)
                    <li>
                        <img src="{{ App\Support\Media::url($photo->path) }}" alt="" loading="lazy">
                        <form method="post" action="{{ route('staff.photos.update', $photo) }}">
                            @csrf @method('PUT')
                            <input name="caption_en" value="{{ $photo->caption_en }}" placeholder="ছবির লেখা, ইংরেজি" aria-label="ছবির লেখা, ইংরেজি" maxlength="200">
                            <input name="caption" value="{{ $photo->caption }}" placeholder="ছবির লেখা, বাংলা" aria-label="ছবির লেখা, বাংলা" maxlength="200">
                            <label class="check"><input type="checkbox" name="is_pinned" value="1" @checked($photo->is_pinned)> হোম পেজে সবার আগে</label>
                            <button class="link">সেভ</button>
                        </form>
                        <button type="button" class="link" data-turn="{{ route('staff.photos.replace', $photo) }}" data-src="{{ App\Support\Media::url($photo->path) }}">কাটুন বা ঘোরান</button>
                        <form method="post" action="{{ route('staff.photos.delete', $photo) }}">@csrf @method('DELETE')<button class="link danger">ট্র্যাশে রাখুন</button></form>
                    </li>
                @endforeach
            </ul>
        </section>
    @endif

    @if ($record->exists && ! $record->is_system)
        <form class="delete" method="post" action="{{ route('staff.records.delete', [$kind, $record->id]) }}">
            @csrf @method('DELETE')
            <button class="link danger">এই {{ $spec['one'] }} ট্র্যাশে রাখুন</button>
            <p class="hint">সাইট থেকে সরে যাবে{{ $kind === 'album' ? ', সব ছবিসহ' : '' }}। ৩০ দিনের মধ্যে ট্র্যাশ থেকে ফেরানো যায়।</p>
        </form>
    @endif
@endsection
