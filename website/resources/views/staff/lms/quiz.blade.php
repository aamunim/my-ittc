@extends('staff.layout')
@section('title', $quiz->exists ? $quiz->t('title') : 'নতুন কুইজ')
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.quizzes') }}">কুইজ</a></p>
    <h1>{{ $quiz->exists ? $quiz->t('title') : 'নতুন কুইজ' }}</h1>
    <p>{{ $subject->t('name') }}। <a href="{{ route('staff.lms.bank', ['subject' => $subject->id]) }}">এই বিষয়ের প্রশ্নব্যাংক</a></p>
    @if ($quiz->exists)<section class="box lms"><h2>ফল</h2>@include('learn.parts.quiz-results')</section>@endif
    <form method="post" action="{{ $quiz->exists ? route('staff.lms.quiz', $quiz) : route('staff.lms.quiz', ['subject' => $subject->id]) }}" data-guard>@csrf<div class="box lms">@include('learn.parts.quiz-form')</div><div class="save"><button class="btn">সেভ করুন</button></div></form>
    @if ($quiz->exists)<form method="post" action="{{ route('staff.lms.quiz.delete', $quiz) }}" data-ask="কুইজটা মুছবেন?">@csrf @method('DELETE')<button class="link">কুইজ মুছুন</button></form>@endif
@endsection
