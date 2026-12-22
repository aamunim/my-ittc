@extends('staff.layout')
@section('title', 'সেটিং')
@section('content')
    <h1>সেটিং</h1>
    <p>হোম পেজের লেখা, ছবি, ভর্তির খবর আর ফি <a href="{{ route('staff.home') }}">হোম পেজ</a> পাতায়।</p>
    @include('staff.languages')
    @include('staff.draft')
    <form method="post" action="{{ route('staff.settings') }}" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}">
        @csrf @method('PUT')
        @foreach ($groups as $group => $fields)
            <fieldset>
                <legend>{{ $group }}</legend>
                @include('staff.fields')
            </fieldset>
        @endforeach
        <div class="save"><button class="btn">সেভ করুন</button> <span class="saved" data-saved></span></div>
    </form>
    @include('staff.versions', ['to' => fn ($v) => route('staff.settings.restore', $v)])
@endsection
