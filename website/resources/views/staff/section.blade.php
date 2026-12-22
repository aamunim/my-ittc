@extends('staff.layout')
@php
    $name = $of['title'] ?? __('The large part at the top');
    // Where what is listed in the section is written.
    $more = ['hero' => ['slide' => __('Slides of the large picture'), 'news' => __('News')], 'notices' => ['notice' => __('Notices')], 'gallery' => ['album' => __('Photo gallery')],
        'reviews' => ['review' => __('Reviews')], 'faq' => ['faq' => __('Questions and answers')], 'principal' => ['page' => __('The full message (page text)')]][$section] ?? [];
@endphp
@section('title', $name)
@section('content')
    <p class="crumb"><a href="{{ route('staff.home') }}">{{ __('Home page') }}</a></p>
    <h1>{{ $name }}</h1>
    @if ($more)<p>{{ __('To add or change what is shown here:') }} @foreach ($more as $kind => $label)<a href="{{ route('staff.records.index', $kind) }}">{{ $label }}</a>{{ $loop->last ? '' : ', ' }}@endforeach</p>@endif
    @include('staff.languages')
    @include('staff.draft')
    <form method="post" action="{{ route('staff.section', $section) }}" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}">
        @csrf @method('PUT')
        <fieldset>
            <legend class="sr">{{ $name }}</legend>
            @if ($of)@include('staff.pair', ['name' => 'section_title', 'label' => __('Title'), 'type' => 'text', 'en' => $of['en'], 'bn' => $of['bn']])@endif
            @include('staff.fields')
        </fieldset>
        <div class="save"><button class="btn">{{ __('Save') }}</button>@include('staff.preview-buttons', ['to' => route('staff.section.preview', $section)]) <span class="saved" data-saved></span></div>
        @if (collect($fields)->contains(fn ($f) => $f[1] === 'image'))<p class="hint">{{ __('New pictures from this phone or computer are seen only after saving. Those chosen from the library also show in the preview.') }}</p>@endif
    </form>
    @include('staff.versions', ['to' => fn ($v) => route('staff.settings.restore', $v)])
@endsection
