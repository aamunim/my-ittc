@extends('staff.layout')
@section('title', $spec['label'])
@section('content')
    <div class="title">
        <h1>{{ $spec['label'] }}</h1>
        <a class="btn" href="{{ route('staff.records.create', $kind) }}">নতুন {{ $spec['one'] }}</a>
    </div>
    @if ($kind === 'slide')<p class="hint">গ ডিজাইনের বড় ছবিতে ভর্তির খবরের পরে একটার পর একটা দেখায়, একসাথে ছয়টা পর্যন্ত। ছবি না দিলে সেটিং পাতার বড় ছবিটাই থাকে।</p>@endif
    @if ($records->total() > 12 || $search !== '')
        <form class="find" role="search">
            <input type="search" name="q" value="{{ $search }}" placeholder="খুঁজুন" aria-label="খুঁজুন">
            <button class="btn line">খুঁজুন</button>
        </form>
    @endif
    @if ($records->isEmpty())
        <p>{{ $search !== '' ? 'এই নামে কিছু পাওয়া যায়নি।' : 'এখনো কিছু যোগ করা হয়নি।' }}</p>
    @else
        <ul class="records">
            @foreach ($records as $r)
                <li>
                    <a href="{{ route('staff.records.edit', [$kind, $r->id]) }}">{{ $r->{$spec['title']} }}</a>
                    <span>{{ collect([
                        $r->published_on || $r->held_on ? App\Support\Bn::date($r->published_on ?? $r->held_on) : null,
                        $r->category, $r->session, $r->is_urgent ? 'জরুরি' : null, $r->is_pinned ? 'সবার ওপরে' : null,
                        $r->ends_on ? App\Support\Bn::date($r->ends_on).' পর্যন্ত' : null,
                    ])->filter()->join(', ') }}</span>
                    @unless ($r->is_published)<em>সাইটে নেই</em>@endunless
                </li>
            @endforeach
        </ul>
        {{ $records->links('parts.pages') }}
    @endif
@endsection
