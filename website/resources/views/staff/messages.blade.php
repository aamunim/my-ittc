@extends('staff.layout')
@section('title', 'আসা বার্তা')
@php use App\Support\Local; @endphp
@section('content')
    <div class="title">
        <h1>আসা বার্তা</h1>
        <a class="btn line" href="{{ route('staff.replies') }}">তৈরি উত্তর</a>
    </div>
    <div @class(['bar', 'behind' => $open])>
        <nav class="tabs" aria-label="কোনগুলো দেখাবে">
            @foreach ($shows as $key => $label)<a href="{{ route('staff.messages', array_filter(['show' => $key])) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }}</a>@endforeach
        </nav>
        <form class="find" action="{{ route('staff.messages') }}" role="search">
            @if ($show)<input type="hidden" name="show" value="{{ $show }}">@endif
            <input type="search" name="q" value="{{ $words }}" placeholder="নাম, ফোন বা লেখা দিয়ে খুঁজুন" aria-label="খুঁজুন" maxlength="80">
        </form>
    </div>
    <div @class(['inbox', 'box', 'open' => $open])>
        <div class="letters">
            <ul>
                @forelse ($messages as $m)
                    <li><a href="{{ route('staff.message', [$m, ...$kept]) }}" @if ($open?->is($m)) aria-current="true" @endif>
                        <b @class(['new' => ! $m->seen_at && ! $m->answered_at])>{{ $m->name }}</b><time>{{ $m->created_at->isToday() ? 'আজ' : Local::shortDate($m->created_at) }}</time>
                        <span>{{ Str::limit($m->body, 90) }}</span>
                        @unless ($m->answered_at)<em>উত্তর বাকি</em>@endunless
                    </a></li>
                @empty
                    <li class="none">{{ $words !== '' || $show !== '' ? 'এমন কোনো বার্তা নেই।' : 'এখনো কোনো বার্তা আসেনি। যোগাযোগ পাতার ফর্ম থেকে পাঠানো বার্তা এখানে জমা হবে।' }}</li>
                @endforelse
            </ul>
            {{ $messages->links('parts.pages') }}
        </div>
        @if ($open)
            <article class="letter">
                <a class="btn line small back" href="{{ route('staff.messages', $kept) }}">সব বার্তা</a>
                <div>
                    <h2>{{ $open->name }}</h2>
                    <p class="hint">{{ $open->contact }}, {{ Local::date($open->created_at) }}</p>
                </div>
                <p class="text">{{ $open->body }}</p>
                @php [$phone, $email] = [$open->phone(), $open->email()]; @endphp
                @if ($phone || $email)
                    <section>
                        <div class="ready">
                            <label for="reply">উত্তর লিখুন</label>
                            @if ($replies)
                                <select data-ready aria-label="তৈরি উত্তর">
                                    <option value="">তৈরি উত্তর বাছুন</option>
                                    @foreach ($replies as $r)<option value="{{ $r['text'] }}">{{ $r['title'] }}</option>@endforeach
                                </select>
                            @endif
                        </div>
                        <textarea id="reply" rows="3" data-reply></textarea>
                        <div class="row">
                            @if ($phone)<a class="btn small wa" href="https://wa.me/{{ $phone }}" data-text="?text=" target="_blank" rel="noopener">WhatsApp-এ পাঠান</a>@endif
                            @if ($email)<a @class(['btn small', 'line' => $phone, 'blue' => ! $phone]) href="mailto:{{ $email }}?subject={{ rawurlencode('আপনার বার্তার উত্তর') }}" data-text="&amp;body="><x-icon name="mail"/>ইমেইলে পাঠান</a>@endif
                            @if ($phone)<a class="btn line small" href="tel:+{{ $phone }}"><x-icon name="phone"/>কল করুন</a>@endif
                        </div>
                    </section>
                @endif
                <form method="post" action="{{ route('staff.message', $open) }}" data-guard>
                    @csrf @method('PUT')
                    <label for="note">নিজেদের জন্য নোট</label>
                    <textarea id="note" name="note" rows="2" maxlength="2000" placeholder="যেমন: রবিবার আবার ফোন করতে হবে">{{ old('note', $open->note) }}</textarea>
                    @if ($open->answered_at)<p class="hint">উত্তর দেওয়া হয়েছে {{ Local::date($open->answered_at) }}{{ $open->answered_by ? ", $open->answered_by" : '' }}।</p>@endif
                    <div class="row">
                        @if ($open->answered_at)
                            <button class="btn small line">নোট সেভ করুন</button>
                            <button class="link" name="answered" value="0">আবার অপেক্ষায় রাখুন</button>
                        @else
                            <button class="btn small blue" name="answered" value="1">উত্তর দেওয়া হয়েছে</button>
                            <button class="btn small line">শুধু নোট সেভ করুন</button>
                        @endif
                    </div>
                </form>
                <form class="delete" method="post" action="{{ route('staff.message', $open) }}">@csrf @method('DELETE')<button class="link danger">ট্র্যাশে রাখুন</button></form>
            </article>
        @elseif ($messages->isNotEmpty())
            <p class="letter none">পড়তে একটা বার্তা বাছুন।</p>
        @endif
    </div>
@endsection
