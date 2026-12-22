@extends('staff.layout')
@section('title', 'তৈরি উত্তর')
@section('content')
    <p class="crumb"><a href="{{ route('staff.messages') }}">আসা বার্তা</a></p>
    <h1>তৈরি উত্তর</h1>
    <p>যে কথা বারবার লিখতে হয় তা এখানে রাখুন। বার্তার উত্তর দেওয়ার সময় নাম বাছলেই লেখাটা বসে যাবে। বাদ দিতে নাম আর লেখা দুটোই ফাঁকা করুন।</p>
    <form method="post" action="{{ route('staff.replies') }}" data-guard>
        @csrf @method('PUT')
        @foreach (old('replies', [...$replies, ...array_fill(0, min(3, max(0, 15 - count($replies))), ['title' => '', 'text' => ''])]) as $i => $r)
            <fieldset>
                <legend class="sr">উত্তর {{ App\Support\Local::digits($i + 1) }}</legend>
                <div class="field"><label for="t{{ $i }}">নাম</label><input id="t{{ $i }}" name="replies[{{ $i }}][title]" value="{{ $r['title'] ?? '' }}" maxlength="60"></div>
                <div class="field"><label for="x{{ $i }}">লেখা</label><textarea id="x{{ $i }}" name="replies[{{ $i }}][text]" rows="3" maxlength="1000">{{ $r['text'] ?? '' }}</textarea></div>
            </fieldset>
        @endforeach
        <div class="save"><button class="btn">সেভ করুন</button></div>
    </form>
@endsection
