@extends('staff.layout')
@section('title', 'LMS: কুইজ')
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>কুইজ</h1><a class="btn line" href="{{ route('staff.lms.bank') }}">প্রশ্নব্যাংক ({{ Local::digits($subjects->sum('bank_count')) }})</a></div>
    @if ($subjects->isEmpty())<p>আগে <a href="{{ route('staff.lms.subjects') }}">একটা বিষয়</a> যোগ করুন।</p>@else
        <form class="find lmsfind" action="{{ route('staff.lms.quiz') }}"><select name="subject" required aria-label="বিষয়"><option value="">বিষয় বাছুন</option>@foreach ($subjects as $s)<option value="{{ $s->id }}">{{ $s->t('name') }}, {{ Local::digits($s->bank_count) }}টি প্রশ্ন</option>@endforeach</select><button class="btn blue"><x-icon name="plus"/>নতুন কুইজ</button></form>
        <ul class="records box">@forelse ($quizzes as $z)<li><a class="grow" href="{{ route('staff.lms.quiz', $z) }}"><b>{{ $z->t('title') }}</b><small>{{ collect([$z->subject->t('name'), $z->batch?->label(), $z->about()])->filter()->join(', ') }}</small></a>@unless ($z->is_published)<span class="tag">লুকানো</span>@endunless<span class="tag b">{{ Local::digits($z->attempts_count) }} জন দিয়েছেন</span></li>@empty<li><div class="grow">এখনো কোনো কুইজ নেই। আগে প্রশ্নব্যাংকে প্রশ্ন রাখুন।</div></li>@endforelse</ul>{{ $quizzes->links('parts.pages') }}
    @endif
@endsection
