@extends('staff.layout')
@section('title', __('Settings'))
@section('content')
    <h1>{{ __('Settings') }}</h1>
    <p>{{ __('Not here? The texts, pictures, admission news and fees of the home page are under:') }} <a href="{{ route('staff.home') }}">{{ __('Home page') }}</a></p>
    @include('staff.languages')
    @include('staff.draft')
    <form method="post" action="{{ route('staff.settings') }}" enctype="multipart/form-data" data-guard data-draft="{{ route('staff.drafts', $subject) }}">
        @csrf @method('PUT')
        @foreach ($groups as $group => $fields)
            <fieldset>
                <legend>{{ __($group) }}</legend>
                @include('staff.fields')
            </fieldset>
        @endforeach
        <div class="save"><button class="btn">{{ __('Save') }}</button> <span class="saved" data-saved></span></div>
    </form>
    @include('staff.versions', ['to' => fn ($v) => route('staff.settings.restore', $v)])
@endsection
