@extends('staff.layout')
@section('title', 'আসা বার্তা')
@section('content')
    <h1>আসা বার্তা</h1>
    @forelse ($messages as $m)
        <article class="message">
            <h2>{{ $m->name }}</h2>
            <p>{{ $m->contact }} <time>{{ App\Support\Local::date($m->created_at) }}</time></p>
            <p class="text">{{ $m->body }}</p>
            <form method="post" action="{{ route('staff.messages.delete', $m) }}" data-confirm="বার্তাটা মুছে ফেলবেন?">@csrf @method('DELETE')<button class="link danger">মুছুন</button></form>
        </article>
    @empty
        <p>এখনো কোনো বার্তা আসেনি। যোগাযোগ পাতার ফর্ম থেকে পাঠানো বার্তা এখানে জমা হবে।</p>
    @endforelse
    {{ $messages->links('parts.pages') }}
@endsection
