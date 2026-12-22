@extends('staff.layout')
@section('title', __('Messages'))
@php use App\Support\Local; @endphp
@section('content')
    <div class="title">
        <h1>{{ __('Messages') }}</h1>
        <a class="btn line" href="{{ route('staff.replies') }}">{{ __('Ready replies') }}</a>
    </div>
    <div @class(['bar', 'behind' => $open])>
        <nav class="tabs" aria-label="{{ __('Which to show') }}">
            @foreach ($shows as $key => $label)<a href="{{ route('staff.messages', array_filter(['show' => $key])) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }}</a>@endforeach
        </nav>
        <form class="find" action="{{ route('staff.messages') }}" role="search">
            @if ($show)<input type="hidden" name="show" value="{{ $show }}">@endif
            <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search by name, phone or text') }}" aria-label="{{ __('Search') }}" maxlength="80">
        </form>
    </div>
    <div @class(['inbox', 'box', 'open' => $open])>
        <div class="letters">
            <ul>
                @forelse ($messages as $m)
                    <li><a href="{{ route('staff.message', [$m, ...$kept]) }}" @if ($open?->is($m)) aria-current="true" @endif>
                        <b @class(['new' => ! $m->seen_at && ! $m->answered_at])>{{ $m->name }}</b><time>{{ $m->created_at->isToday() ? __('Today') : Local::shortDate($m->created_at) }}</time>
                        <span>{{ Str::limit($m->body, 90) }}</span>
                        @unless ($m->answered_at)<em>{{ __('Waiting') }}</em>@endunless
                    </a></li>
                @empty
                    <li class="none">{{ $words !== '' || $show !== '' ? __('No such message.') : __('No messages yet. What visitors send from the contact page comes here.') }}</li>
                @endforelse
            </ul>
            {{ $messages->links('parts.pages') }}
        </div>
        @if ($open)
            <article class="letter">
                <a class="btn line small back" href="{{ route('staff.messages', $kept) }}">{{ __('All messages') }}</a>
                <div>
                    <h2>{{ $open->name }}</h2>
                    <p class="hint">{{ $open->contact }}, {{ Local::date($open->created_at) }}</p>
                </div>
                <p class="text">{{ $open->body }}</p>
                @php [$phone, $email] = [$open->phone(), $open->email()]; @endphp
                @if ($phone || $email)
                    <section>
                        <div class="ready">
                            <label for="reply">{{ __('Write a reply') }}</label>
                            @if ($replies)
                                <select data-ready aria-label="{{ __('Ready replies') }}">
                                    <option value="">{{ __('Choose a ready reply') }}</option>
                                    @foreach ($replies as $r)<option value="{{ $r['text'] }}">{{ $r['title'] }}</option>@endforeach
                                </select>
                            @endif
                        </div>
                        <textarea id="reply" rows="3" data-reply></textarea>
                        <div class="row">
                            @if ($phone)<a class="btn small wa" href="https://wa.me/{{ $phone }}" data-text="?text=" target="_blank" rel="noopener">{{ __('Send by WhatsApp') }}</a>@endif
                            @if ($email)<a @class(['btn small', 'line' => $phone, 'blue' => ! $phone]) href="mailto:{{ $email }}?subject={{ rawurlencode(__('Reply to your message')) }}" data-text="&amp;body="><x-icon name="mail"/>{{ __('Send by email') }}</a>@endif
                            @if ($phone)<a class="btn line small" href="tel:+{{ $phone }}"><x-icon name="phone"/>{{ __('Call') }}</a>@endif
                        </div>
                    </section>
                @endif
                <form method="post" action="{{ route('staff.message', $open) }}" data-guard>
                    @csrf @method('PUT')
                    <label for="note">{{ __('Note for the office') }}</label>
                    <textarea id="note" name="note" rows="2" maxlength="2000" placeholder="{{ __('For example: call again on Sunday') }}">{{ old('note', $open->note) }}</textarea>
                    @if ($open->answered_at)<p class="hint">{{ __('Answered :answeredat:answeredby.', ['answeredat' => Local::date($open->answered_at), 'answeredby' => $open->answered_by ? ", $open->answered_by" : '']) }}</p>@endif
                    <div class="row">
                        @if ($open->answered_at)
                            <button class="btn small line">{{ __('Save note') }}</button>
                            <button class="link" name="answered" value="0">{{ __('Put back in waiting') }}</button>
                        @else
                            <button class="btn small blue" name="answered" value="1">{{ __('Answered') }}</button>
                            <button class="btn small line">{{ __('Save only the note') }}</button>
                        @endif
                    </div>
                </form>
                <form class="delete" method="post" action="{{ route('staff.message', $open) }}">@csrf @method('DELETE')<button class="link danger">{{ __('Move to trash') }}</button></form>
            </article>
        @elseif ($messages->isNotEmpty())
            <p class="letter none">{{ __('Choose a message to read it.') }}</p>
        @endif
    </div>
@endsection
