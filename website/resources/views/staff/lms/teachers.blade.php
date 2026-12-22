@extends('staff.layout')
@section('title', 'LMS: শিক্ষক')
@php use App\Support\Local; @endphp
@section('content')
    <h1>শিক্ষক</h1>
    @if ($login = session('login'))
        @php $text = "ITTC Learn-এ ঢোকার ঠিকানা: ".route('learn.login')."\nমোবাইল নম্বর: $login[1]\nপ্রথম পাসওয়ার্ড: $login[2]\nঢুকে নিজের পাসওয়ার্ড বসিয়ে নিন।"; @endphp
        <div class="ok" role="status">
            <div>
                <p>{{ $login[0] }}: প্রথম পাসওয়ার্ড <b class="pass">{{ $login[2] }}</b></p>
                <p>এটা আর দেখানো হবে না, এখনই শিক্ষককে জানিয়ে দিন। তিনি প্রথমবার ঢুকে নিজের পাসওয়ার্ড বসাবেন।</p>
                <p><a class="btn wa" href="https://wa.me/88{{ $login[1] }}?text={{ rawurlencode($text) }}" target="_blank" rel="noopener">WhatsApp-এ পাঠান</a></p>
            </div>
        </div>
    @endif
    <section class="box lms">
        <h2>নতুন শিক্ষক</h2>
        <p>এই নম্বর আর পাসওয়ার্ড দিয়ে শিক্ষক LMS-এ ঢুকবেন। Staff only বা ফি-র হিসাব দেখবেন না।</p>
        <form class="line-form" method="post" action="{{ route('staff.lms.teachers') }}">
            @csrf
            <label>নাম<input name="name" value="{{ old('name') }}" required maxlength="200"></label>
            <label>নাম (ইংরেজি)<input name="name_en" value="{{ old('name_en') }}" maxlength="200"></label>
            <label>মোবাইল নম্বর<input name="phone" value="{{ old('phone') }}" inputmode="tel" required maxlength="20"></label>
            <button class="btn blue">যোগ করুন</button>
        </form>
    </section>
    @if ($teachers->isNotEmpty())
        <ul class="records box">
            @foreach ($teachers as $t)
                <li>
                    <details class="grow person">
                        <summary><b>{{ $t->name }}</b>@unless ($t->is_active) <em>ঢুকতে পারবেন না</em>@endunless
                            <small>{{ $t->phone }}, {{ $t->seen_at ? 'শেষ ঢুকেছেন '.Local::date($t->seen_at) : 'এখনো ঢোকেননি' }}</small></summary>
                        <form class="line-form" method="post" action="{{ route('staff.lms.teachers.save', $t) }}">
                            @csrf @method('PUT')
                            <label>নাম<input name="name" value="{{ $t->name }}" required maxlength="200"></label>
                            <label>নাম (ইংরেজি)<input name="name_en" value="{{ $t->name_en }}" maxlength="200"></label>
                            <label>মোবাইল নম্বর<input name="phone" value="{{ $t->phone }}" inputmode="tel" required maxlength="20"></label>
                            <label class="check"><input type="checkbox" name="is_active" value="1" @checked($t->is_active)> ঢুকতে পারবেন</label>
                            <button class="btn">সেভ করুন</button>
                        </form>
                        <form method="post" action="{{ route('staff.lms.teachers.password', $t) }}" data-ask="{{ $t->name }}: নতুন পাসওয়ার্ড দেবেন? এখনকার পাসওয়ার্ড আর চলবে না।">@csrf<button class="link">পাসওয়ার্ড ভুলে গেছেন? নতুন একটা দিন</button></form>
                    </details>
                </li>
            @endforeach
        </ul>
    @endif
@endsection
