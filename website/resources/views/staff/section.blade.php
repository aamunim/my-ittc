@extends('staff.layout')
@php
    $name = $site->part($section);
    // Its texts and lists first, then how it looks.
    $fields = collect($fields);
    $dress = $of ? $fields->only(array_map(fn ($part) => "{$section}_$part", ['look', 'head', 'ground', 'gap', 'place'])) : collect();
    // Where what is listed in the section is written.
    $more = ['hero' => ['slide' => __('Slides of the large picture'), 'news' => __('News')], 'slider' => ['slide' => __('Slides of the large picture')], 'notices' => ['notice' => __('Notices')], 'gallery' => ['album' => __('Photo gallery')],
        'reviews' => ['review' => __('Reviews')], 'faq' => ['faq' => __('Questions and answers')], 'principal' => ['page' => __('The full message (page text)')]][$section] ?? [];
@endphp
@section('title', $name)
@section('content')
    @if ($section === 'kinds')<p class="crumb"><a href="{{ route('staff.records.index', 'notice') }}">{{ __('Notices') }}</a></p>@elseif ($section !== 'helpline')<p class="crumb"><a href="{{ route('staff.home') }}">{{ __('Home page') }}</a></p>@endif
    <h1>{{ $name }}</h1>
    @if ($section === 'helpline')<p class="lead">{{ __('The round button at the corner of every page. It opens these names, each with a button to call and one for WhatsApp.') }}</p>@endif
    @if ($more)<p>{{ __('To add or change what is shown here:') }} @foreach ($more as $kind => $label)<a href="{{ route('staff.records.index', $kind) }}">{{ $label }}</a>{{ $loop->last ? '' : ', ' }}@endforeach</p>@endif
    @if ($section === 'hero')<p class="hint">{{ __('In the Gold and Black designs each slide has its own title, text, picture and buttons. The ones here are for the other designs, for a slide without a picture, and for when there are no slides. The admission news is also in the menu.') }}</p>@endif
    @if ($section === 'slider')<p class="hint">{{ __('These are for the Gold and Black designs. The Black one always has its words in the middle, whatever slider design is chosen here.') }}</p>@endif
    @if ($section !== 'slider')@include('staff.languages')@endif
    @include('staff.draft')
    <form method="post" action="{{ route('staff.section', $section) }}" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}">
        @csrf @method('PUT')
        <fieldset>
            <legend class="sr">{{ $name }}</legend>
            @if ($of)@include('staff.pair', ['name' => 'section_title', 'label' => __('Title'), 'type' => 'text', 'en' => $of['en'], 'bn' => $of['bn']])@endif
            @include('staff.fields', ['fields' => $fields->diffKeys($dress)])
        </fieldset>
        @if ($dress->isNotEmpty())
            <fieldset>
                <legend>{{ __('Look of the section') }}</legend>
                <p class="hint">{{ __('These are for the Gold design.') }}</p>
                @include('staff.fields', ['fields' => $dress])
            </fieldset>
        @endif
        <div class="save"><button class="btn">{{ __('Save') }}</button>@include('staff.preview-buttons', ['to' => route('staff.section.preview', $section)]) <span class="saved" data-saved></span></div>
        @if (collect($fields)->contains(fn ($f) => $f[1] === 'image'))<p class="hint">{{ __('New pictures from this phone or computer are seen only after saving. Those chosen from the library also show in the preview.') }}</p>@endif
    </form>
    @include('staff.live', ['to' => route('staff.section.preview', $section), 'part' => $of ? $section : ''])
    @include('staff.versions', ['to' => fn ($v) => route('staff.settings.restore', $v)])
@endsection
