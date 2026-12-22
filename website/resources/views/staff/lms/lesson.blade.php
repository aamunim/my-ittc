@extends('staff.layout')
@section('title', $lesson->exists ? $lesson->t('title') : 'নতুন পাঠ')
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.subjects') }}">বিষয় ও পাঠ</a> › <a href="{{ route('staff.lms.subject', $subject) }}">{{ $subject->t('name') }}</a></p>
    <h1>{{ $lesson->exists ? $lesson->t('title') : 'নতুন পাঠ' }}</h1>
    <form method="post" action="{{ route('staff.lms.lesson', array_filter([$subject->id, $lesson->id])) }}" enctype="multipart/form-data" data-guard>
        @csrf
        <fieldset>
            @include('learn.parts.lesson-form')
            <label class="check"><input type="checkbox" name="is_published" value="1" @checked(old('kind') ? old('is_published') : $lesson->is_published)> ছাত্ররা দেখবে</label>
        </fieldset>
        <div class="save"><button class="btn">সেভ করুন</button>@if ($lesson->file)<a href="{{ route('staff.lms.file', $lesson->file) }}" target="_blank" rel="noopener">এখনকার PDF দেখুন</a>@endif</div>
    </form>
    @if ($lesson->exists)<form method="post" action="{{ route('staff.lms.lesson.delete', $lesson) }}" data-ask="পাঠটা মুছবেন? কে শেষ করেছেন আর ছাত্রদের নোটও মুছে যাবে। শুধু সরাতে চাইলে &quot;ছাত্ররা দেখবে&quot; টিক তুলে দিন।">@csrf @method('DELETE')<button class="link">পাঠটা মুছুন</button></form>@endif
@endsection
