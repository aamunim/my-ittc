@extends($area.'.layout')
@section('title', __('Choose your own password'))
@section('content')
    <form class="lg" method="post" action="{{ route("$area.password") }}">
        @csrf
        <h1>{{ __('Choose your own password') }}</h1>
        <p>{{ __('The office gave you a password for the first time. From now on only you will know it.') }}</p>
        <label class="fld"><span>{{ __('The password from the office') }}</span><input type="password" name="current" autocomplete="current-password" required maxlength="200" autofocus></label>
        <label class="fld"><span>{{ __('New password') }}</span><input type="password" name="new" autocomplete="new-password" required minlength="8" maxlength="72"></label>
        <label class="fld"><span>{{ __('The new password again') }}</span><input type="password" name="new_confirmation" autocomplete="new-password" required maxlength="72"></label>
        <small>{{ __('At least 8 characters.') }}</small>
        <button class="btn blue">{{ __('Save and go in') }}</button>
    </form>
@endsection
