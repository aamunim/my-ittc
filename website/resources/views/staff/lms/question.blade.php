@extends('staff.layout')
@section('title', $question->exists ? 'প্রশ্ন বদলান' : 'প্রশ্ন যোগ করুন')
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.bank', ['subject' => $subject->id]) }}">প্রশ্নব্যাংক: {{ $subject->t('name') }}</a></p>
    <h1>{{ $question->exists ? 'প্রশ্ন বদলান' : 'প্রশ্ন যোগ করুন' }}</h1>
    @unless ($question->exists)<details class="box lms" @if (old('many')) open @endif><summary>একসাথে অনেক প্রশ্ন পেস্ট করুন</summary><form method="post" action="{{ route('staff.lms.bank.question', $subject) }}">@csrf @include('learn.parts.bank-many')<button class="btn blue">সব যোগ করুন</button></form></details>@endunless
    <form method="post" action="{{ route('staff.lms.bank.question', array_filter([$subject->id, $question->id])) }}" data-guard>@csrf<div class="box lms">@include('learn.parts.bank-form')</div><div class="save"><button class="btn">{{ $question->exists ? 'সেভ করুন' : 'যোগ করুন' }}</button></div></form>
    @if ($question->exists)<form method="post" action="{{ route('staff.lms.bank.delete', [$subject, $question]) }}" data-ask="প্রশ্নটা মুছবেন?">@csrf @method('DELETE')<button class="link">প্রশ্ন মুছুন</button></form>@endif
@endsection
