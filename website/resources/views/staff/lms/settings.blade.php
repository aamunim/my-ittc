@extends('staff.layout')
@section('title', 'LMS সেটিং')
@php
    use App\Support\{Learn, Local};
    $state = old('state', Learn::state());
    $act = old('act', $fee['act']);
    $open = old('act') ? old('open', []) : $fee['open'];
    $states = ['off' => 'কেউ ঢুকতে পারবেন না। মেনুতেও LMS দেখাবে না', 'test' => 'শুধু শিক্ষক আর নিচে লেখা রোলগুলো ঢুকতে পারবেন', 'on' => 'চালু সব প্রশিক্ষণার্থী ঢুকতে পারবেন'];
    $acts = ['none' => 'LMS-এ ফি-র কথা দেখাবে না', 'remind' => 'ওপরে হলুদ বার্তা, সব অংশ খোলা', 'limit' => 'কোনগুলো খোলা থাকবে নিচে বেছে দিন', 'lock' => 'টাকা দিলে নিজে থেকেই খুলবে'];
@endphp
@section('content')
    <h1>LMS সেটিং</h1>
    <form method="post" action="{{ route('staff.lms.settings') }}" data-guard>
        @csrf @method('PUT')
        <fieldset class="choices-of">
            <legend>LMS চালু বা বন্ধ</legend>
            @foreach (Learn::STATES as $key => $label)
                <label class="sel"><input type="radio" name="state" value="{{ $key }}" @checked($state === $key)><span><b>{{ $label }}</b><small>{{ $states[$key] }}</small></span></label>
            @endforeach
            <div class="field"><label for="testers">পরীক্ষার রোলগুলো (কমা বা নতুন লাইনে আলাদা করে)</label><textarea id="testers" name="testers" rows="2">{{ old('testers', Learn::raw('testers')) }}</textarea></div>
        </fieldset>
        <fieldset class="choices-of" id="fee">
            <legend>ফি বাকি থাকলে</legend>
            @foreach (Learn::ACTS as $key => $label)
                <label class="sel"><input type="radio" name="act" value="{{ $key }}" @checked($act === $key)><span><b>{{ $label }}</b><small>{{ $acts[$key] }}</small></span></label>
            @endforeach
            <div class="field parts-of">
                <b>"কিছু অংশ বন্ধ" হলে যা খোলা থাকবে</b>
                @foreach (Learn::PARTS as $key => $label)
                    <label class="check"><input type="checkbox" name="open[]" value="{{ $key }}" @checked(in_array($key, $open))> {{ $label }}</label>
                @endforeach
            </div>
            <div class="pair">
                <div class="field"><label for="days">কিস্তির তারিখের পর কত দিন পার হলে</label><input id="days" type="number" name="days" min="0" max="365" value="{{ old('days', $fee['days']) }}" required></div>
                <div class="field"><label for="min">কমপক্ষে কত টাকা বাকি থাকলে</label><input id="min" type="number" name="min" min="0" max="1000000" value="{{ old('min', $fee['min']) }}" required></div>
            </div>
            <p class="note">সেভ করা নিয়মে এখন {{ Local::digits($caught) }} জন পড়ছেন, {{ Local::digits($count) }} জনের মধ্যে। কাউকে আলাদা ছাড় দিতে <a href="{{ route('staff.lms.students') }}">প্রশিক্ষণার্থী</a> পাতায় "ছাড় দিন" চাপুন।</p>
        </fieldset>
        <fieldset>
            <legend>অ্যাসাইনমেন্ট জমা</legend>
            <div class="pair">
                <div class="field"><label for="late">শেষ তারিখের পরে জমা দিলে</label><select id="late" name="late">@foreach (Learn::LATE as $key => $label)<option value="{{ $key }}" @selected(old('late', Learn::late()) === $key)>{{ $label }}</option>@endforeach</select></div>
                <div class="field"><label for="cap">এক জমায় সর্বোচ্চ কত MB (২৪ পর্যন্ত)</label><input id="cap" type="number" name="cap" min="1" max="{{ Learn::MOST }}" value="{{ old('cap', Learn::cap()) }}" required></div>
            </div>
        </fieldset>
        <fieldset>
            <legend>ইন-কোর্স নম্বরের ভাগ</legend>
            @include('staff.lms.split', ['split' => App\Support\Gradebook::split()])
            <p class="note">যোগফল ১০০ হতে হবে। যে ভাগ লাগবে না সেখানে ০ দিন। কোনো বিষয়ের ভাগ আলাদা হলে <a href="{{ route('staff.lms.grades') }}">নম্বর ও ফল</a> পাতা থেকে দিন।</p>
        </fieldset>
        <fieldset>
            <legend>শিক্ষক ও প্রশ্নোত্তর</legend>
            <label class="check"><input type="checkbox" name="teachers_add" value="1" @checked(old('act') ? old('teachers_add') : Learn::teachersAdd())> শিক্ষক নিজেও নিজের বিষয়ে পাঠ ও ম্যাটেরিয়াল যোগ করতে পারবেন</label>
            <label class="check"><input type="checkbox" name="anonymous" value="1" @checked(old('act') ? old('anonymous') : Learn::anonymous())> প্রশ্নে সহপাঠীদের কাছে নাম লুকানো যাবে (শিক্ষক দেখবেন)</label>
        </fieldset>
        <div class="save"><button class="btn">সেভ করুন</button></div>
    </form>
@endsection
