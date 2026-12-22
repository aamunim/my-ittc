@extends('staff.layout')
@section('title', 'ডিজাইন')
@section('content')
    <h1>ডিজাইন</h1>
    <p>যখন যেটা খুশি চালু করুন। লেখা, ছবি আর নোটিশ সবগুলোতেই একই থাকে।</p>
    <div class="designs">
        @foreach (config('site.designs') as $key => $design)
            <section @class(['on' => $site->design === $key])>
                <div class="thumb {{ $key }}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                <h2>{{ $design['name'] }}</h2>
                <p>{{ $design['about'] }}</p>
                <div class="row">
                    @if ($site->design === $key)
                        <b class="live">এখন চলছে</b>
                    @else
                        <form method="post" action="{{ route('staff.design') }}">
                            @csrf @method('PUT')
                            <input type="hidden" name="design" value="{{ $key }}">
                            <button class="btn">এটা চালু করুন</button>
                        </form>
                    @endif
                    <a href="{{ route('staff.preview', $key) }}">আগে দেখে নিন</a>
                </div>
            </section>
        @endforeach
    </div>
@endsection
