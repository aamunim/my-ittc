@extends('staff.layout')
@php
    $name = $of['bn'] ?? 'ওপরের বড় অংশ';
    // Where what is listed in the section is written.
    $more = ['hero' => ['slide' => 'বড় ছবির স্লাইড', 'news' => 'নতুন খবর'], 'notices' => ['notice' => 'নোটিশ'], 'gallery' => ['album' => 'ছবির গ্যালারি'],
        'reviews' => ['review' => 'রিভিউ'], 'faq' => ['faq' => 'প্রশ্ন ও উত্তর'], 'principal' => ['page' => 'পুরো বাণী (পাতার লেখা)']][$section] ?? [];
@endphp
@section('title', $name)
@section('content')
    <p class="crumb"><a href="{{ route('staff.home') }}">হোম পেজ</a></p>
    <h1>{{ $name }}</h1>
    @if ($more)<p>এখানে যা দেখায় তা যোগ করতে বা বদলাতে: @foreach ($more as $kind => $label)<a href="{{ route('staff.records.index', $kind) }}">{{ $label }}</a>{{ $loop->last ? '।' : ', ' }}@endforeach</p>@endif
    @include('staff.languages')
    @include('staff.draft')
    <form method="post" action="{{ route('staff.section', $section) }}" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}">
        @csrf @method('PUT')
        <fieldset>
            <legend class="sr">{{ $name }}</legend>
            @if ($of)@include('staff.pair', ['name' => 'section_title', 'label' => 'শিরোনাম', 'type' => 'text', 'en' => $of['en'], 'bn' => $of['bn']])@endif
            @include('staff.fields')
        </fieldset>
        <div class="save"><button class="btn">সেভ করুন</button>@include('staff.preview-buttons', ['to' => route('staff.section.preview', $section)]) <span class="saved" data-saved></span></div>
        @if (collect($fields)->contains(fn ($f) => $f[1] === 'image'))<p class="hint">ফোন বা কম্পিউটার থেকে নতুন তোলা ছবি সেভ করার পরেই দেখা যায়। লাইব্রেরি থেকে বাছলে আগে দেখে নেওয়ার পাতাতেও আসে।</p>@endif
    </form>
    @include('staff.versions', ['to' => fn ($v) => route('staff.settings.restore', $v)])
@endsection
