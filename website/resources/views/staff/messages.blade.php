@extends('staff.layout')
@section('title', 'আসা বার্তা')
@section('content')
    <h1>আসা বার্তা</h1>
    @if ($words !== '')<p class="hint">"{{ $words }}" আছে এমন বার্তা। <a href="{{ route('staff.messages') }}">সব বার্তা</a></p>@endif
    @forelse ($messages as $m)
        <article @class(['message', 'waiting' => ! $m->answered_at]) id="m-{{ $m->id }}">
            <h2>{{ $m->name }}</h2>
            <p>{{ $m->contact }} <time>{{ App\Support\Local::date($m->created_at) }}</time></p>
            <p class="text">{{ $m->body }}</p>
            <div class="row">
                <form method="post" action="{{ route('staff.messages.answer', $m) }}">
                    @csrf @method('PUT')
                    <input type="hidden" name="answered" value="{{ $m->answered_at ? 0 : 1 }}">
                    <button @class(['btn blue small' => ! $m->answered_at, 'link' => $m->answered_at])>{{ $m->answered_at ? 'আবার অপেক্ষায় রাখুন' : 'উত্তর দেওয়া হয়েছে' }}</button>
                </form>
                <form method="post" action="{{ route('staff.messages.delete', $m) }}" data-confirm="বার্তাটা মুছে ফেলবেন?">@csrf @method('DELETE')<button class="link danger">মুছুন</button></form>
            </div>
        </article>
    @empty
        <p>{{ $words !== '' ? 'এমন কোনো বার্তা নেই।' : 'এখনো কোনো বার্তা আসেনি। যোগাযোগ পাতার ফর্ম থেকে পাঠানো বার্তা এখানে জমা হবে।' }}</p>
    @endforelse
    {{ $messages->links('parts.pages') }}
@endsection
