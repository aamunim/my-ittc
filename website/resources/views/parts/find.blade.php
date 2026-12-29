<form class="find" role="search" action="{{ route('search') }}">
    <input type="search" name="q" value="{{ $search ?? '' }}" maxlength="80" placeholder="{{ __('Search the college') }}" aria-label="{{ __('Search the college') }}">
    <button class="btn">{{ __('Search') }}</button>
</form>
