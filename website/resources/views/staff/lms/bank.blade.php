@extends('staff.layout')
@section('title', 'LMS: প্রশ্নব্যাংক')
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.quizzes') }}">কুইজ</a></p>
    <div class="title"><h1>প্রশ্নব্যাংক</h1>@if ($of)<a class="btn blue" href="{{ route('staff.lms.bank.question', $of) }}"><x-icon name="plus"/>প্রশ্ন যোগ করুন</a>@endif</div>
    <form class="find lmsfind" role="search"><select name="subject" aria-label="বিষয়" data-go><option value="">সব বিষয়</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of?->id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><input type="search" name="q" value="{{ $words }}" placeholder="প্রশ্নে খুঁজুন" aria-label="খুঁজুন"><button class="btn line">খুঁজুন</button></form>
    @unless ($of)<p>প্রশ্ন যোগ করতে আগে বিষয় বাছুন।</p>@endunless
    <ul class="records box">@forelse ($questions as $q)<li><a class="grow" href="{{ route('staff.lms.bank.question', [$q->subject_id, $q->id]) }}"><b>{{ Str::limit($q->body, 200) }}</b><small>{{ collect([$q->options[0], $of ? null : $q->subject->t('name'), $q->chapter?->t('title')])->filter()->join(', ') }}</small></a>@if ($q->in_practice)<span class="tag b">অনুশীলন</span>@endif @if ($q->quizzes_count)<span class="tag">{{ Local::digits($q->quizzes_count) }}টি কুইজে</span>@endif</li>@empty<li><div class="grow">এখানে এখনো কোনো প্রশ্ন নেই।</div></li>@endforelse</ul>{{ $questions->links('parts.pages') }}
@endsection
