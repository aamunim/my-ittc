@extends('staff.layout')
@section('title', __('Design'))
@section('content')
    <h1>{{ __('Design') }}</h1>
    <p>{{ __('Switch to any of them whenever you like. Texts, pictures and notices stay the same in all.') }}</p>
    <div class="designs">
        @foreach (config('site.designs') as $key => $design)
            <section @class(['on' => $site->design === $key])>
                <div class="thumb {{ $key }}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                <h2>{{ __($design['name']) }}</h2>
                <p>{{ __($design['about']) }}</p>
                <div class="row">
                    @if ($site->design === $key)
                        <b class="live">{{ __('In use now') }}</b>
                    @else
                        <form method="post" action="{{ route('staff.design') }}">
                            @csrf @method('PUT')
                            <input type="hidden" name="design" value="{{ $key }}">
                            <button class="btn">{{ __('Use this one') }}</button>
                        </form>
                    @endif
                    <a href="{{ route('staff.preview', $key) }}">{{ __('Preview') }}</a>
                </div>
            </section>
        @endforeach
    </div>
@endsection
