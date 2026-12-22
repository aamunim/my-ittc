@extends('staff.layout')
@section('title', 'হোম পেজ সাজানো')
@section('content')
    <h1>হোম পেজ সাজানো</h1>
    <p>কোন অংশ দেখাবে, কোনটা আগে থাকবে আর কী নামে থাকবে ঠিক করুন। ওপরের বড় শিরোনাম, ছবি আর ভর্তির খবর <a href="{{ route('staff.settings') }}">সেটিং</a> পাতায়।</p>
    <form method="post" action="{{ route('staff.home') }}" data-guard>
        @csrf @method('PUT')
        <ol class="sections">
            @foreach ($sections as $key => $s)
                <li>
                    <input type="hidden" name="sections[{{ $key }}][show]" value="0">
                    <label class="check"><input type="checkbox" name="sections[{{ $key }}][show]" value="1" @checked($s['show'])> দেখান</label>
                    <label class="grow"><span class="sr">ইংরেজি নাম</span><input name="sections[{{ $key }}][title_en]" value="{{ $s['en'] }}" maxlength="80" placeholder="English"></label>
                    <label class="grow"><span class="sr">বাংলা নাম</span><input name="sections[{{ $key }}][title]" value="{{ $s['bn'] }}" maxlength="80" placeholder="বাংলা"></label>
                    <label class="order"><span class="sr">ক্রম</span><input type="number" name="sections[{{ $key }}][position]" value="{{ $loop->iteration }}" min="1" max="99"></label>
                    <span class="moves"><button type="button" data-move="-1" aria-label="ওপরে নিন">↑</button><button type="button" data-move="1" aria-label="নিচে নিন">↓</button></span>
                </li>
            @endforeach
        </ol>
        <p class="hint">"সংখ্যায় কলেজ" আর "সাধারণ জিজ্ঞাসা" শুধু গ ডিজাইনের হোম পেজে আসে। সংখ্যাগুলো সব সময় বড় ছবির ঠিক নিচে থাকে, আর জিজ্ঞাসা দেখা যায় অন্তত একটা প্রশ্ন যোগ করলে।</p>
        <p class="hint">খ ডিজাইনে কোর্স ফি ভর্তির টিকিটেই থাকে, তাই আলাদা করে আসে না। "MY ITTC অ্যাপ" আর রেটিংয়ের শিরোনাম সাইট নিজে বসায়।</p>
        <button class="btn">সেভ করুন</button>
    </form>
@endsection
