@extends('staff.layout')
@section('title', 'LMS: প্রশ্নোত্তর')
@php use App\Support\Local; @endphp
@section('content')
    <h1>প্রশ্নোত্তর</h1>
    <p>উত্তর দেন শিক্ষকেরা, LMS-এর পাতা থেকে। এখান থেকে সব দেখা যায়, আর দরকারে মোছা যায়।</p>
    <form class="find lmsfind" role="search"><select name="subject" aria-label="বিষয়" data-go><option value="">সব বিষয়</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) request('subject') === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
        <select name="open" aria-label="উত্তর" data-go><option value="">সব প্রশ্ন</option><option value="1" @selected(request('open'))>উত্তর বাকি</option></select>
        <input type="search" name="q" value="{{ $words }}" placeholder="প্রশ্নে খুঁজুন" aria-label="খুঁজুন"><button class="btn line">খুঁজুন</button></form>
    @if ($questions->isEmpty())<p>কোনো প্রশ্ন নেই।</p>@else
        <ul class="records box">@foreach ($questions as $q)<li><div class="grow"><b>{{ $q->body }}</b><small>{{ collect([$q->by(), $q->subject->t('name'), $q->lesson?->t('title'), Local::date($q->created_at)])->filter()->join(', ') }}</small>
            @foreach ($q->answers as $a)<div class="said">{{ $a->body }}@if ($a->voice_id) <span class="tag b">ভয়েস</span>@endif<small>{{ $a->by() }} <button form="a{{ $a->id }}" class="link">মুছুন</button></small><form id="a{{ $a->id }}" method="post" action="{{ route('staff.lms.answer.delete', $a) }}" data-ask="উত্তরটা মুছবেন?">@csrf @method('DELETE')</form></div>@endforeach</div>
            @if ($q->answers->isEmpty())<span class="tag y">উত্তর বাকি</span>@endif<form method="post" action="{{ route('staff.lms.question.delete', $q) }}" data-ask="প্রশ্নটা আর তার উত্তরগুলো মুছবেন?">@csrf @method('DELETE')<button class="btn line small">মুছুন</button></form></li>@endforeach</ul>{{ $questions->links('parts.pages') }}
    @endif
@endsection
